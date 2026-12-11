const express = require('express');
const fs = require('fs');
const path = require('path');
const { invalidateStateCache } = require('./dataAccess');

/**
 * Hierarchical Medicine Registration Routes:
 * Medicine -> Raw Materials -> Individual Raw Material Batch Details -> Medicine Production Batch
 *
 * Supports both PostgreSQL (when V2 DATABASE_URL is configured) and isolated local JSON
 * storage (local_state_backup.json & data.json) when running in local V2 mode.
 */
module.exports = function medicineRoutes(pool, generateId, realTimeEvents) {
  const router = express.Router();

  const BACKUP_PATH = path.join(__dirname, 'local_state_backup.json');
  const DATA_PATH = path.join(__dirname, 'data.json');

  function isLocalFallbackError(err) {
    if (!err) return false;
    const msg = String(err.message || '');
    return (
      msg.includes('V2_LOCAL_MODE_ISOLATED') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('relation') ||
      err.code === 'ECONNREFUSED' ||
      err.code === '42P01'
    );
  }

  function readLocalStore() {
    let store = null;
    for (const p of [BACKUP_PATH, DATA_PATH]) {
      if (fs.existsSync(p)) {
        try {
          store = JSON.parse(fs.readFileSync(p, 'utf8'));
          break;
        } catch (e) {
          // try next file
        }
      }
    }
    if (!store || typeof store !== 'object') store = {};
    if (!Array.isArray(store.medicines)) store.medicines = [];
    if (!Array.isArray(store.rawMaterials)) store.rawMaterials = [];
    if (!Array.isArray(store.rawMaterialBatches)) store.rawMaterialBatches = [];
    if (!Array.isArray(store.medicineProductionBatches)) store.medicineProductionBatches = [];
    if (!Array.isArray(store.batches)) store.batches = [];
    if (!Array.isArray(store.projects)) store.projects = [];
    return store;
  }

  function writeLocalStore(store) {
    const json = JSON.stringify(store, null, 2);
    for (const p of [BACKUP_PATH, DATA_PATH]) {
      try {
        fs.writeFileSync(p, json, 'utf8');
      } catch (e) {
        console.warn('[MedicineRoutes] Failed writing local store:', p, e.message);
      }
    }
    invalidateStateCache();
  }

  function validateDateRange(mfgDate, expDate) {
    if (mfgDate && expDate) {
      const m = new Date(mfgDate);
      const e = new Date(expDate);
      if (Number.isNaN(m.getTime()) || Number.isNaN(e.getTime())) {
        return 'Invalid date format.';
      }
      if (e < m) {
        return 'Expiry Date cannot be earlier than Manufacturing Date.';
      }
    }
    return null;
  }

  function buildHierarchy(medicines, rawMaterials, rawMaterialBatches, productionBatches) {
    return medicines.map((med) => {
      const medRms = rawMaterials
        .filter((rm) => rm.medicinePk === med.id)
        .map((rm) => ({
          ...rm,
          batches: rawMaterialBatches.filter(
            (b) => b.rawMaterialId === rm.id && b.medicinePk === med.id
          ),
        }));

      const medProdBatches = productionBatches.filter((pb) => pb.medicinePk === med.id);

      return {
        ...med,
        rawMaterials: medRms,
        productionBatches: medProdBatches,
      };
    });
  }

  function mapPgMedicine(r) {
    return {
      id: r.id,
      medicineName: r.medicine_name,
      medicineId: r.medicine_id,
      category: r.category || '',
      strength: r.strength || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function mapPgRawMaterial(r) {
    return {
      id: r.id,
      medicinePk: r.medicine_pk,
      materialName: r.material_name,
      specification: r.specification || '',
      quantityPerBatch: r.quantity_per_batch || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function mapPgRmBatch(r) {
    return {
      id: r.id,
      rawMaterialId: r.raw_material_id,
      medicinePk: r.medicine_pk,
      batchNumber: r.batch_number,
      supplierName: r.supplier_name || '',
      batchQuantity: r.batch_quantity || '',
      manufacturingDate: r.manufacturing_date || '',
      expiryDate: r.expiry_date || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function mapPgProdBatch(r) {
    return {
      id: r.id,
      medicinePk: r.medicine_pk,
      productionBatchNumber: r.production_batch_number,
      manufacturingDate: r.manufacturing_date || '',
      targetQuantity: r.target_quantity || '',
      expiryDate: r.expiry_date || '',
      linkedProjectId: r.linked_project_id || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function emitUpdate(type, payload) {
    if (realTimeEvents && typeof realTimeEvents.emit === 'function') {
      realTimeEvents.emit('telemetry', { type, payload, timestamp: new Date().toISOString() });
    }
  }

  // --- GET /api/medicines (Full nested hierarchy) ---
  router.get('/medicines', async (req, res) => {
    try {
      const [medRes, rmRes, rmbRes, pbRes] = await Promise.all([
        pool.query('SELECT * FROM medicines ORDER BY created_at ASC'),
        pool.query('SELECT * FROM raw_materials ORDER BY created_at ASC'),
        pool.query('SELECT * FROM raw_material_batches ORDER BY created_at ASC'),
        pool.query('SELECT * FROM medicine_production_batches ORDER BY created_at ASC'),
      ]);
      const hierarchy = buildHierarchy(
        medRes.rows.map(mapPgMedicine),
        rmRes.rows.map(mapPgRawMaterial),
        rmbRes.rows.map(mapPgRmBatch),
        pbRes.rows.map(mapPgProdBatch)
      );
      return res.json(hierarchy);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        return res.json(
          buildHierarchy(
            store.medicines,
            store.rawMaterials,
            store.rawMaterialBatches,
            store.medicineProductionBatches
          )
        );
      }
      console.error('Failed to list medicines:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- Level 1: Medicine CRUD ---
  router.post('/medicines', async (req, res) => {
    const medicineName = String(req.body.medicineName || '').trim();
    const medicineId = String(req.body.medicineId || '').trim();
    const category = String(req.body.category || '').trim();
    const strength = String(req.body.strength || '').trim();

    if (!medicineName || !medicineId) {
      return res.status(400).json({ error: 'Medicine Name and Medicine ID are required.' });
    }

    const id = `med-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `INSERT INTO medicines (id, medicine_name, medicine_id, category, strength, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING *`,
        [id, medicineName, medicineId, category, strength, now]
      );
      invalidateStateCache();
      const created = { ...mapPgMedicine(result.rows[0]), rawMaterials: [], productionBatches: [] };
      emitUpdate('medicine_created', created);
      return res.status(201).json(created);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const duplicate = store.medicines.find(
          (m) => m.medicineId.toLowerCase() === medicineId.toLowerCase()
        );
        if (duplicate) {
          return res.status(409).json({ error: `Medicine ID "${medicineId}" already exists.` });
        }
        const record = {
          id,
          medicineName,
          medicineId,
          category,
          strength,
          createdAt: now,
          updatedAt: now,
        };
        store.medicines.push(record);
        writeLocalStore(store);
        const created = { ...record, rawMaterials: [], productionBatches: [] };
        emitUpdate('medicine_created', created);
        return res.status(201).json(created);
      }
      console.error('Failed to create medicine:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/medicines/:id', async (req, res) => {
    const { id } = req.params;
    const medicineName = String(req.body.medicineName || '').trim();
    const medicineId = String(req.body.medicineId || '').trim();
    const category = String(req.body.category || '').trim();
    const strength = String(req.body.strength || '').trim();

    if (!medicineName || !medicineId) {
      return res.status(400).json({ error: 'Medicine Name and Medicine ID are required.' });
    }

    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `UPDATE medicines
         SET medicine_name = $1, medicine_id = $2, category = $3, strength = $4, updated_at = $5
         WHERE id = $6 RETURNING *`,
        [medicineName, medicineId, category, strength, now, id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Medicine not found.' });
      invalidateStateCache();
      const updated = mapPgMedicine(result.rows[0]);
      emitUpdate('medicine_updated', updated);
      return res.json(updated);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.medicines.findIndex((m) => m.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Medicine not found.' });
        store.medicines[idx] = {
          ...store.medicines[idx],
          medicineName,
          medicineId,
          category,
          strength,
          updatedAt: now,
        };
        writeLocalStore(store);
        emitUpdate('medicine_updated', store.medicines[idx]);
        return res.json(store.medicines[idx]);
      }
      console.error('Failed to update medicine:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/medicines/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query('DELETE FROM medicines WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Medicine not found.' });
      invalidateStateCache();
      emitUpdate('medicine_deleted', { id });
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const exists = store.medicines.some((m) => m.id === id);
        if (!exists) return res.status(404).json({ error: 'Medicine not found.' });
        store.medicines = store.medicines.filter((m) => m.id !== id);
        store.rawMaterials = store.rawMaterials.filter((rm) => rm.medicinePk !== id);
        store.rawMaterialBatches = store.rawMaterialBatches.filter((b) => b.medicinePk !== id);
        store.medicineProductionBatches = store.medicineProductionBatches.filter(
          (pb) => pb.medicinePk !== id
        );
        writeLocalStore(store);
        emitUpdate('medicine_deleted', { id });
        return res.json({ success: true });
      }
      console.error('Failed to delete medicine:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- Level 2: Raw Material CRUD (under a specific Medicine) ---
  router.post('/medicines/:medicineId/raw-materials', async (req, res) => {
    const medicinePk = req.params.medicineId;
    const materialName = String(req.body.materialName || '').trim();
    const specification = String(req.body.specification || '').trim();
    const quantityPerBatch = String(req.body.quantityPerBatch || '').trim();

    if (!materialName) {
      return res.status(400).json({ error: 'Raw Material Name is required.' });
    }

    const id = `rm-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const medCheck = await pool.query('SELECT id FROM medicines WHERE id = $1', [medicinePk]);
      if (medCheck.rows.length === 0) return res.status(404).json({ error: 'Parent medicine not found.' });

      const result = await pool.query(
        `INSERT INTO raw_materials (id, medicine_pk, material_name, specification, quantity_per_batch, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING *`,
        [id, medicinePk, materialName, specification, quantityPerBatch, now]
      );
      invalidateStateCache();
      const created = { ...mapPgRawMaterial(result.rows[0]), batches: [] };
      emitUpdate('raw_material_created', created);
      return res.status(201).json(created);
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.medicines.some((m) => m.id === medicinePk)) {
          return res.status(404).json({ error: 'Parent medicine not found.' });
        }
        const record = {
          id,
          medicinePk,
          materialName,
          specification,
          quantityPerBatch,
          createdAt: now,
          updatedAt: now,
        };
        store.rawMaterials.push(record);
        writeLocalStore(store);
        const created = { ...record, batches: [] };
        emitUpdate('raw_material_created', created);
        return res.status(201).json(created);
      }
      console.error('Failed to add raw material:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/raw-materials/:id', async (req, res) => {
    const { id } = req.params;
    const materialName = String(req.body.materialName || '').trim();
    const specification = String(req.body.specification || '').trim();
    const quantityPerBatch = String(req.body.quantityPerBatch || '').trim();

    if (!materialName) {
      return res.status(400).json({ error: 'Raw Material Name is required.' });
    }

    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `UPDATE raw_materials
         SET material_name = $1, specification = $2, quantity_per_batch = $3, updated_at = $4
         WHERE id = $5 RETURNING *`,
        [materialName, specification, quantityPerBatch, now, id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Raw material not found.' });
      invalidateStateCache();
      return res.json(mapPgRawMaterial(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.rawMaterials.findIndex((rm) => rm.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Raw material not found.' });
        store.rawMaterials[idx] = {
          ...store.rawMaterials[idx],
          materialName,
          specification,
          quantityPerBatch,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json(store.rawMaterials[idx]);
      }
      console.error('Failed to update raw material:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/raw-materials/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query('DELETE FROM raw_materials WHERE id = $1 RETURNING id', [id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Raw material not found.' });
      invalidateStateCache();
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.rawMaterials.some((rm) => rm.id === id)) {
          return res.status(404).json({ error: 'Raw material not found.' });
        }
        store.rawMaterials = store.rawMaterials.filter((rm) => rm.id !== id);
        store.rawMaterialBatches = store.rawMaterialBatches.filter((b) => b.rawMaterialId !== id);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete raw material:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- Level 3: Individual Raw Material Batch CRUD (linked to Raw Material + Medicine) ---
  router.post('/raw-materials/:rawMaterialId/batches', async (req, res) => {
    const { rawMaterialId } = req.params;
    const batchNumber = String(req.body.batchNumber || '').trim();
    const supplierName = String(req.body.supplierName || '').trim();
    const batchQuantity = String(req.body.batchQuantity || '').trim();
    const manufacturingDate = String(req.body.manufacturingDate || '').trim();
    const expiryDate = String(req.body.expiryDate || '').trim();

    if (!batchNumber || !supplierName || !batchQuantity) {
      return res.status(400).json({
        error: 'Raw Material Batch Number, Supplier Name, and Batch Quantity are required.',
      });
    }
    const dateErr = validateDateRange(manufacturingDate, expiryDate);
    if (dateErr) return res.status(400).json({ error: dateErr });

    const id = `rmb-${generateId()}`;
    const now = new Date().toISOString();

    try {
      const rmRes = await pool.query('SELECT id, medicine_pk FROM raw_materials WHERE id = $1', [
        rawMaterialId,
      ]);
      if (rmRes.rows.length === 0) return res.status(404).json({ error: 'Parent raw material not found.' });
      const medicinePk = rmRes.rows[0].medicine_pk;

      const result = await pool.query(
        `INSERT INTO raw_material_batches
         (id, raw_material_id, medicine_pk, batch_number, supplier_name, batch_quantity, manufacturing_date, expiry_date, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING *`,
        [
          id,
          rawMaterialId,
          medicinePk,
          batchNumber,
          supplierName,
          batchQuantity,
          manufacturingDate,
          expiryDate,
          now,
        ]
      );
      invalidateStateCache();
      return res.status(201).json(mapPgRmBatch(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const rm = store.rawMaterials.find((r) => r.id === rawMaterialId);
        if (!rm) return res.status(404).json({ error: 'Parent raw material not found.' });
        const record = {
          id,
          rawMaterialId,
          medicinePk: rm.medicinePk,
          batchNumber,
          supplierName,
          batchQuantity,
          manufacturingDate,
          expiryDate,
          createdAt: now,
          updatedAt: now,
        };
        store.rawMaterialBatches.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to add raw material batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/raw-material-batches/:id', async (req, res) => {
    const { id } = req.params;
    const batchNumber = String(req.body.batchNumber || '').trim();
    const supplierName = String(req.body.supplierName || '').trim();
    const batchQuantity = String(req.body.batchQuantity || '').trim();
    const manufacturingDate = String(req.body.manufacturingDate || '').trim();
    const expiryDate = String(req.body.expiryDate || '').trim();

    if (!batchNumber || !supplierName || !batchQuantity) {
      return res.status(400).json({
        error: 'Raw Material Batch Number, Supplier Name, and Batch Quantity are required.',
      });
    }
    const dateErr = validateDateRange(manufacturingDate, expiryDate);
    if (dateErr) return res.status(400).json({ error: dateErr });

    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `UPDATE raw_material_batches
         SET batch_number = $1, supplier_name = $2, batch_quantity = $3, manufacturing_date = $4, expiry_date = $5, updated_at = $6
         WHERE id = $7 RETURNING *`,
        [batchNumber, supplierName, batchQuantity, manufacturingDate, expiryDate, now, id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Raw material batch not found.' });
      invalidateStateCache();
      return res.json(mapPgRmBatch(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.rawMaterialBatches.findIndex((b) => b.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Raw material batch not found.' });
        store.rawMaterialBatches[idx] = {
          ...store.rawMaterialBatches[idx],
          batchNumber,
          supplierName,
          batchQuantity,
          manufacturingDate,
          expiryDate,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json(store.rawMaterialBatches[idx]);
      }
      console.error('Failed to update raw material batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/raw-material-batches/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query('DELETE FROM raw_material_batches WHERE id = $1 RETURNING id', [
        id,
      ]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Raw material batch not found.' });
      invalidateStateCache();
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        if (!store.rawMaterialBatches.some((b) => b.id === id)) {
          return res.status(404).json({ error: 'Raw material batch not found.' });
        }
        store.rawMaterialBatches = store.rawMaterialBatches.filter((b) => b.id !== id);
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete raw material batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  // --- Level 4: Medicine Production Batch CRUD (linked to Medicine) ---
  router.post('/medicines/:medicineId/production-batches', async (req, res) => {
    const medicinePk = req.params.medicineId;
    const productionBatchNumber = String(req.body.productionBatchNumber || '').trim();
    const manufacturingDate = String(req.body.manufacturingDate || '').trim();
    const targetQuantity = String(req.body.targetQuantity || '').trim();
    const expiryDate = String(req.body.expiryDate || '').trim();

    if (!productionBatchNumber || !manufacturingDate || !targetQuantity || !expiryDate) {
      return res.status(400).json({
        error:
          'Production Batch Number, Manufacturing Date, Target Production Quantity, and Expiry Date are required.',
      });
    }
    const dateErr = validateDateRange(manufacturingDate, expiryDate);
    if (dateErr) return res.status(400).json({ error: dateErr });

    const id = `pb-${generateId()}`;
    const linkedProjectId = generateId();
    const now = new Date().toISOString();

    try {
      const medRes = await pool.query('SELECT * FROM medicines WHERE id = $1', [medicinePk]);
      if (medRes.rows.length === 0) return res.status(404).json({ error: 'Parent medicine not found.' });
      const med = mapPgMedicine(medRes.rows[0]);

      const numericTarget = parseFloat(String(targetQuantity).replace(/[^0-9.]/g, '')) || null;
      await pool.query(
        `INSERT INTO projects (id, name, product, batch_number, department, line, status, target_quantity, current_stage, qc_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7, 'Raw Material Receipt', 'In Progress', $8)
         ON CONFLICT DO NOTHING`,
        [
          linkedProjectId,
          `${med.medicineName} (${med.strength || med.medicineId}) - ${productionBatchNumber}`,
          `${med.medicineName} ${med.strength || ''}`.trim(),
          productionBatchNumber,
          med.category || 'Solid Dosage Formulation',
          'Line 1 - Granulation & Tablet Press',
          numericTarget,
          `Linked to Medicine ID: ${med.medicineId}. Mfg: ${manufacturingDate}, Exp: ${expiryDate}`,
        ]
      ).catch(() => {});

      const result = await pool.query(
        `INSERT INTO medicine_production_batches
         (id, medicine_pk, production_batch_number, manufacturing_date, target_quantity, expiry_date, linked_project_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
        [
          id,
          medicinePk,
          productionBatchNumber,
          manufacturingDate,
          targetQuantity,
          expiryDate,
          linkedProjectId,
          now,
        ]
      );
      invalidateStateCache();
      return res.status(201).json(mapPgProdBatch(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const med = store.medicines.find((m) => m.id === medicinePk);
        if (!med) return res.status(404).json({ error: 'Parent medicine not found.' });

        const numericTarget = parseFloat(String(targetQuantity).replace(/[^0-9.]/g, '')) || null;
        const linkedBatch = {
          id: linkedProjectId,
          name: `${med.medicineName} (${med.strength || med.medicineId}) - ${productionBatchNumber}`,
          product: `${med.medicineName} ${med.strength || ''}`.trim(),
          batchNumber: productionBatchNumber,
          department: med.category || 'Solid Dosage Formulation',
          line: 'Line 1 - Granulation & Tablet Press',
          status: 'Active',
          targetQuantity: numericTarget,
          currentStage: 'Raw Material Receipt',
          qcStatus: 'In Progress',
          notes: `Linked to Medicine ID: ${med.medicineId}. Mfg: ${manufacturingDate}, Exp: ${expiryDate}`,
          createdAt: now,
        };
        store.batches.unshift(linkedBatch);
        store.projects.unshift(linkedBatch);

        const record = {
          id,
          medicinePk,
          productionBatchNumber,
          manufacturingDate,
          targetQuantity,
          expiryDate,
          linkedProjectId,
          createdAt: now,
          updatedAt: now,
        };
        store.medicineProductionBatches.push(record);
        writeLocalStore(store);
        return res.status(201).json(record);
      }
      console.error('Failed to add production batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.put('/production-batches/:id', async (req, res) => {
    const { id } = req.params;
    const productionBatchNumber = String(req.body.productionBatchNumber || '').trim();
    const manufacturingDate = String(req.body.manufacturingDate || '').trim();
    const targetQuantity = String(req.body.targetQuantity || '').trim();
    const expiryDate = String(req.body.expiryDate || '').trim();

    if (!productionBatchNumber || !manufacturingDate || !targetQuantity || !expiryDate) {
      return res.status(400).json({
        error:
          'Production Batch Number, Manufacturing Date, Target Production Quantity, and Expiry Date are required.',
      });
    }
    const dateErr = validateDateRange(manufacturingDate, expiryDate);
    if (dateErr) return res.status(400).json({ error: dateErr });

    const now = new Date().toISOString();

    try {
      const result = await pool.query(
        `UPDATE medicine_production_batches
         SET production_batch_number = $1, manufacturing_date = $2, target_quantity = $3, expiry_date = $4, updated_at = $5
         WHERE id = $6 RETURNING *`,
        [productionBatchNumber, manufacturingDate, targetQuantity, expiryDate, now, id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Production batch not found.' });
      invalidateStateCache();
      return res.json(mapPgProdBatch(result.rows[0]));
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const idx = store.medicineProductionBatches.findIndex((pb) => pb.id === id);
        if (idx === -1) return res.status(404).json({ error: 'Production batch not found.' });
        store.medicineProductionBatches[idx] = {
          ...store.medicineProductionBatches[idx],
          productionBatchNumber,
          manufacturingDate,
          targetQuantity,
          expiryDate,
          updatedAt: now,
        };
        writeLocalStore(store);
        return res.json(store.medicineProductionBatches[idx]);
      }
      console.error('Failed to update production batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  router.delete('/production-batches/:id', async (req, res) => {
    const { id } = req.params;
    try {
      const result = await pool.query(
        'DELETE FROM medicine_production_batches WHERE id = $1 RETURNING id, linked_project_id',
        [id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Production batch not found.' });
      if (result.rows[0].linked_project_id) {
        await pool.query('DELETE FROM projects WHERE id = $1', [result.rows[0].linked_project_id]).catch(() => {});
      }
      invalidateStateCache();
      return res.json({ success: true });
    } catch (err) {
      if (isLocalFallbackError(err)) {
        const store = readLocalStore();
        const existing = store.medicineProductionBatches.find((pb) => pb.id === id);
        if (!existing) return res.status(404).json({ error: 'Production batch not found.' });
        store.medicineProductionBatches = store.medicineProductionBatches.filter((pb) => pb.id !== id);
        if (existing.linkedProjectId) {
          store.batches = store.batches.filter((b) => b.id !== existing.linkedProjectId);
          store.projects = store.projects.filter((p) => p.id !== existing.linkedProjectId);
        }
        writeLocalStore(store);
        return res.json({ success: true });
      }
      console.error('Failed to delete production batch:', err);
      return res.status(500).json({ error: 'Database error.' });
    }
  });

  return router;
};
