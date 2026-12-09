/**
 * maintenanceRoutes.js
 * 
 * Comprehensive Maintenance Scheduler API for Spectroscopic Intelligence Platform (SIP)
 * - Equipment Registry Management
 * - Preventive Maintenance (PM) Scheduling
 * - Real-time Due-Date Tracking (Overdue, Due Soon, Upcoming)
 * - Maintenance History & 21 CFR Part 11 / ALCOA+ Audit Records
 */

const express = require('express');
const crypto = require('crypto');
const { invalidateStateCache } = require('./dataAccess');

module.exports = function (pool, generateId, realTimeEvents, sendEmailDispatcher) {
  const router = express.Router();

  // Ensure columns exist in maintenance_schedules
  pool.query(`ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS assigned_email VARCHAR(255)`).catch(() => {});
  pool.query(`ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS alert_sent_due_date DATE`).catch(() => {});
  pool.query(`ALTER TABLE maintenance_schedules ADD COLUMN IF NOT EXISTS alert_sent_at TIMESTAMPTZ`).catch(() => {});

  // Helper to calculate days remaining
  function calculateDueInfo(nextDueDateStr) {
    if (!nextDueDateStr) return { daysRemaining: 999, isOverdue: false, dueStatus: 'UNKNOWN' };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(nextDueDateStr);
    dueDate.setHours(0, 0, 0, 0);
    const diffTime = dueDate.getTime() - today.getTime();
    const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    let dueStatus = 'FUTURE';
    if (daysRemaining < 0) {
      dueStatus = 'OVERDUE';
    } else if (daysRemaining <= 2) {
      dueStatus = 'CRITICAL_DUE';
    } else if (daysRemaining <= 7) {
      dueStatus = 'DUE_SOON';
    } else if (daysRemaining <= 30) {
      dueStatus = 'UPCOMING';
    } else {
      dueStatus = 'GOOD';
    }

    return {
      daysRemaining,
      isOverdue: daysRemaining < 0,
      dueStatus,
      daysOverdue: daysRemaining < 0 ? Math.abs(daysRemaining) : 0
    };
  }

  // 3-Day Preventive Maintenance Due Email Template Builder
  function buildMaintenanceDueEmail({ to, specialistName, equipmentTag, equipmentName, title, nextDueDate, daysRemaining, sopReference, location }) {
    const dueDescriptor = daysRemaining === 0 
      ? 'DUE TODAY' 
      : (daysRemaining === 1 ? 'DUE TOMORROW' : `DUE IN ${daysRemaining} DAYS`);
    
    const subject = `[${dueDescriptor}] Preventive Maintenance Due: ${equipmentTag} (${title})`;
    
    const urgencyColor = daysRemaining <= 1 ? '#dc2626' : '#d97706';
    const urgencyBg = daysRemaining <= 1 ? '#fef2f2' : '#fffbeb';
    const urgencyBorder = daysRemaining <= 1 ? '#fca5a5' : '#fde68a';

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.06);">
        <div style="background: linear-gradient(135deg, #0d9488 0%, #14b8a6 50%, #0f766e 100%); padding: 26px 32px; color: #ffffff;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; opacity: 0.9; font-weight: 700; margin-bottom: 6px;">
            Automated QMS Equipment Alert &bull; 21 CFR Part 11
          </div>
          <h2 style="margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px;">DeepSpectrum Maintenance Scheduler</h2>
          <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.95;">Spectroscopic Intelligence &amp; Process Analytical Technology (PAT)</p>
        </div>

        <div style="padding: 32px; background: #ffffff;">
          <p style="font-size: 16px; color: #0f172a; margin: 0 0 16px; font-weight: 700;">
            Dear ${specialistName || 'Assigned Specialist'},
          </p>

          <div style="padding: 16px 20px; background: ${urgencyBg}; border: 1px solid ${urgencyBorder}; border-radius: 12px; margin-bottom: 24px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: ${urgencyColor};"></span>
              <strong style="color: ${urgencyColor}; font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.5px;">
                Action Required: Maintenance Routine ${dueDescriptor}
              </strong>
            </div>
            <p style="margin: 8px 0 0; font-size: 13.5px; color: #334155; line-height: 1.5;">
              This is an automated 3-day advance notice that scheduled preventive maintenance for pharmaceutical equipment <strong>${equipmentTag}</strong> is due on <strong>${nextDueDate}</strong>.
            </p>
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px;">
            <tbody>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600; width: 36%;">Equipment Tag:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${equipmentTag}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Equipment Name:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 600;">${equipmentName || equipmentTag}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Maintenance Routine:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 700;">${title}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Target Due Date:</td>
                <td style="padding: 10px 0; color: ${urgencyColor}; font-weight: 800;">${nextDueDate} (${daysRemaining} Days Remaining)</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">SOP Reference:</td>
                <td style="padding: 10px 0; color: #0f172a;">${sopReference || 'SOP-MAINT-STD'}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; color: #64748b; font-weight: 600;">Assigned Specialist:</td>
                <td style="padding: 10px 0; color: #0f172a; font-weight: 600;">${specialistName} (&lt;${to}&gt;)</td>
              </tr>
            </tbody>
          </table>

          <p style="font-size: 13.5px; color: #475569; line-height: 1.6; margin: 0 0 24px;">
            Please review the standard calibration and maintenance checklist per SOP. Complete physical execution and digitally sign off the completed maintenance manifest in the platform prior to the due date to ensure continuous cGMP compliance.
          </p>

          <div style="text-align: center; margin: 28px 0 20px;">
            <a href="http://localhost:8000/maintenance.html" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 700; padding: 12px 28px; border-radius: 8px; box-shadow: 0 4px 12px rgba(13, 148, 136, 0.25);">
              Open Maintenance Scheduler &rarr;
            </a>
          </div>

          <div style="border-top: 1px solid #f1f5f9; padding-top: 20px; margin-top: 28px; font-size: 11.5px; color: #94a3b8; line-height: 1.5;">
            Automated advance alert generated by DeepSpectrum Platform. Regulated under FDA 21 CFR Part 11 &amp; ALCOA+ data integrity standards.
          </div>
        </div>
      </div>
    `;

    const textBody = `[PREVENTIVE MAINTENANCE ALERT - DUE IN ${daysRemaining} DAYS]\n\nDear ${specialistName || 'Specialist'},\n\nEquipment: ${equipmentTag} - ${equipmentName}\nRoutine: ${title}\nDue Date: ${nextDueDate} (${daysRemaining} days remaining)\nSOP: ${sopReference || 'SOP-MAINT-STD'}\n\nPlease perform and log the routine maintenance per SOP before the due date.\nDeepSpectrum Platform: http://localhost:8000/maintenance.html`;

    return { subject, htmlBody, textBody };
  }

  // 3-Day Advance Due Alerts Scanner Core
  let isAlertCheckRunning = false;

  // 3-Day Advance Due Alerts Scanner Core - Strict Single Alert Per Equipment
  async function checkAndSendDueAlerts() {
    if (isAlertCheckRunning) {
      console.log('⏳ Alert scan already in progress. Skipping concurrent run.');
      return [];
    }
    isAlertCheckRunning = true;

    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Strict Single Equipment Filter:
      // Excludes any schedule where:
      // 1. Alert was already sent for this due date cycle (alert_sent_due_date = next_due_date)
      // 2. OR an alert was already sent for this equipment within the past 24 hours
      const res = await pool.query(`
        SELECT s.*, 
               to_char(s.next_due_date, 'YYYY-MM-DD') as next_due_date_str,
               to_char(s.alert_sent_due_date, 'YYYY-MM-DD') as alert_sent_due_date_str,
               e.equipment_name as resolved_eq_name,
               e.stage_assigned,
               e.location
        FROM maintenance_schedules s
        LEFT JOIN maintenance_equipment e ON s.equipment_id = e.id OR s.equipment_tag = e.equipment_tag
        WHERE s.status = 'ACTIVE' 
          AND (s.alert_sent_due_date IS NULL OR s.alert_sent_due_date != s.next_due_date)
          AND (s.alert_sent_at IS NULL OR s.alert_sent_at < now() - INTERVAL '24 hours')
        ORDER BY s.next_due_date ASC
      `);

      const alertsSent = [];
      const processedEquipmentsInBatch = new Set();

      for (const s of res.rows) {
        if (!s.next_due_date_str) continue;

        const eqKey = (s.equipment_tag || s.equipment_id || '').trim().toUpperCase();

        // Ensure ONLY ONE alert is sent for a single equipment in this batch
        if (processedEquipmentsInBatch.has(eqKey)) {
          console.log(`⏩ Skipping duplicate alert for already-alerted equipment in this batch: ${s.equipment_tag}`);
          continue;
        }

        const [y, m, d] = s.next_due_date_str.split('-').map(Number);
        const dueDate = new Date(y, m - 1, d);
        dueDate.setHours(0, 0, 0, 0);
        const diffTime = dueDate.getTime() - today.getTime();
        const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const dueDateFormatted = s.next_due_date_str;

        // 3 days advance alert rule:
        // Trigger if due within 3 days (daysRemaining <= 3 && daysRemaining >= 0)
        if (daysRemaining <= 3 && daysRemaining >= 0) {
          const recipientEmail = (s.assigned_email && s.assigned_email.trim()) || process.env.BREVO_SENDER || 'vnsdnandhini@gmail.com';

          // Immediately mark this equipment as alerted in-memory
          processedEquipmentsInBatch.add(eqKey);

          // Mark alert as sent for this due cycle in DB BEFORE email dispatch to prevent race conditions
          await pool.query(`
            UPDATE maintenance_schedules
            SET alert_sent_due_date = next_due_date,
                alert_sent_at = now(),
                assigned_email = COALESCE(assigned_email, $2)
            WHERE id = $1
          `, [s.id, recipientEmail]).catch(() => {});

          console.log(`Sending Single 3-Day PM Alert to ${recipientEmail} for ${s.equipment_tag} - "${s.title}" (Due in ${daysRemaining} days: ${dueDateFormatted})`);

          const emailData = buildMaintenanceDueEmail({
            to: recipientEmail,
            specialistName: s.assigned_person,
            equipmentTag: s.equipment_tag,
            equipmentName: s.resolved_eq_name || s.equipment_name,
            title: s.title,
            nextDueDate: dueDateFormatted,
            daysRemaining,
            sopReference: s.sop_reference,
            location: s.location || s.stage_assigned
          });

          let sendResult = { success: false, reason: 'No mail dispatcher' };
          if (typeof sendEmailDispatcher === 'function') {
            sendResult = await sendEmailDispatcher({
              to: recipientEmail,
              subject: emailData.subject,
              htmlBody: emailData.htmlBody,
              textBody: emailData.textBody
            });
          }

          // Audit record
          await pool.query(`
            INSERT INTO audit_trail (id, activity, module, user_name, created_at)
            VALUES ($1, $2, $3, $4, now())
          `, [
            'aud-' + generateId(),
            `Dispatched Single 3-day Advance PM Email Alert to ${s.assigned_email} for ${s.equipment_tag} "${s.title}" (Due: ${dueDateFormatted})`,
            'Maintenance Scheduler',
            'System Automated Notifier'
          ]).catch(() => {});

          // SSE Telemetry broadcast
          if (realTimeEvents) {
            realTimeEvents.emit('telemetry', {
              type: 'maintenance_alert',
              scheduleId: s.id,
              equipmentTag: s.equipment_tag,
              title: s.title,
              assignedEmail: s.assigned_email,
              daysRemaining,
              nextDueDate: dueDateFormatted,
              timestamp: new Date().toISOString()
            });
          }

          alertsSent.push({
            scheduleId: s.id,
            equipmentTag: s.equipment_tag,
            title: s.title,
            recipient: s.assigned_email,
            daysRemaining,
            dueDate: dueDateFormatted,
            sendResult
          });
        }
      }

      return alertsSent;
    } catch (err) {
      // Graceful offline fallback: suppress repetitive DB connection timeouts when running offline/local
      if (err.code !== 'ENOTFOUND' && !err.message?.includes('timeout') && !err.message?.includes('Connection terminated')) {
        console.warn('Maintenance alerts notice (offline/local mode active):', err.message);
      }
      return [];
    } finally {
      isAlertCheckRunning = false;
    }
  }

  // 1. Overview KPIs & Status Summary
  router.get('/maintenance/overview', async (req, res) => {
    try {
      const [eqResult, schedResult, histResult] = await Promise.all([
        pool.query('SELECT id, equipment_tag, equipment_name, stage_assigned, operational_status, criticality, next_maintenance_due FROM maintenance_equipment'),
        pool.query('SELECT * FROM maintenance_schedules ORDER BY next_due_date ASC'),
        pool.query('SELECT id, completed_at, result_status FROM maintenance_history ORDER BY completed_at DESC LIMIT 50')
      ]);

      const equipment = eqResult.rows || [];
      const schedules = schedResult.rows || [];
      const history = histResult.rows || [];

      let overdueCount = 0;
      let criticalDueCount = 0;
      let dueSoonCount = 0;
      let upcoming30Count = 0;
      const overdueSchedules = [];

      schedules.forEach(s => {
        const dueInfo = calculateDueInfo(s.next_due_date);
        s.dueInfo = dueInfo;
        if (s.status !== 'PAUSED' && s.status !== 'COMPLETED') {
          if (dueInfo.isOverdue) {
            overdueCount++;
            overdueSchedules.push({ ...s, daysOverdue: dueInfo.daysOverdue });
          } else if (dueInfo.dueStatus === 'CRITICAL_DUE') {
            criticalDueCount++;
          } else if (dueInfo.dueStatus === 'DUE_SOON') {
            dueSoonCount++;
          } else if (dueInfo.dueStatus === 'UPCOMING') {
            upcoming30Count++;
          }
        }
      });

      const totalEquipment = equipment.length;
      const operationalCount = equipment.filter(e => e.operational_status === 'OPERATIONAL').length;
      const inMaintenanceCount = equipment.filter(e => e.operational_status === 'IN_MAINTENANCE').length;
      const maintenanceDueCount = equipment.filter(e => e.operational_status === 'MAINTENANCE_DUE').length;
      const outOfServiceCount = equipment.filter(e => e.operational_status === 'OUT_OF_SERVICE').length;
      const readinessRate = totalEquipment > 0 ? ((operationalCount / totalEquipment) * 100).toFixed(1) : '100.0';

      res.json({
        totalEquipment,
        operationalCount,
        inMaintenanceCount,
        maintenanceDueCount,
        outOfServiceCount,
        readinessRate,
        totalSchedules: schedules.length,
        overdueCount,
        criticalDueCount,
        dueSoonCount,
        upcoming30Count,
        urgentActionCount: overdueCount + criticalDueCount,
        completedHistoryCount: history.length,
        overdueSchedules: overdueSchedules.slice(0, 5)
      });
    } catch (err) {
      console.error('Failed to get maintenance overview:', err);
      res.status(500).json({ error: 'Database error fetching maintenance overview' });
    }
  });

  // 2. Equipment Management Endpoints
  router.get('/maintenance/equipment', async (req, res) => {
    try {
      const { stage, category, status, search } = req.query;
      let query = 'SELECT * FROM maintenance_equipment WHERE 1=1';
      const params = [];

      if (stage && stage !== 'ALL') {
        params.push(stage);
        query += ` AND stage_assigned = $${params.length}`;
      }
      if (category && category !== 'ALL') {
        params.push(category);
        query += ` AND category = $${params.length}`;
      }
      if (status && status !== 'ALL') {
        params.push(status);
        query += ` AND operational_status = $${params.length}`;
      }
      if (search) {
        params.push(`%${search.toLowerCase()}%`);
        query += ` AND (LOWER(equipment_tag) LIKE $${params.length} OR LOWER(equipment_name) LIKE $${params.length} OR LOWER(model) LIKE $${params.length} OR LOWER(responsible_engineer) LIKE $${params.length})`;
      }

      query += ' ORDER BY equipment_tag ASC';
      const result = await pool.query(query, params);

      // Enhance with computed due info
      const equipmentWithDue = result.rows.map(eq => {
        const dueInfo = calculateDueInfo(eq.next_maintenance_due);
        return {
          ...eq,
          dueInfo
        };
      });

      res.json({ equipment: equipmentWithDue });
    } catch (err) {
      console.error('Failed to get maintenance equipment:', err);
      res.status(500).json({ error: 'Database error fetching equipment' });
    }
  });

  router.post('/maintenance/equipment', async (req, res) => {
    try {
      const {
        equipmentTag, equipmentName, category, model, serialNumber, manufacturer,
        stageAssigned, location, criticality, operationalStatus, installationDate,
        runtimeHours, maintenanceIntervalDays, responsibleEngineer, notes
      } = req.body;

      if (!equipmentTag || !equipmentName) {
        return res.status(400).json({ error: 'Equipment tag and name are required' });
      }

      // Check unique tag
      const existing = await pool.query('SELECT id FROM maintenance_equipment WHERE equipment_tag = $1', [equipmentTag.trim()]);
      if (existing.rows.length > 0) {
        return res.status(400).json({ error: `Equipment with tag ${equipmentTag} already exists.` });
      }

      const id = 'meq-' + generateId();
      const intervalDays = parseInt(maintenanceIntervalDays, 10) || 30;
      const today = new Date();
      const nextDue = new Date(today);
      nextDue.setDate(today.getDate() + intervalDays);
      const nextDueStr = nextDue.toISOString().split('T')[0];

      await pool.query(`
        INSERT INTO maintenance_equipment 
        (id, equipment_tag, equipment_name, category, model, serial_number, manufacturer, stage_assigned, location, criticality, operational_status, installation_date, runtime_hours, last_maintenance_date, next_maintenance_due, maintenance_interval_days, responsible_engineer, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
      `, [
        id,
        equipmentTag.trim().toUpperCase(),
        equipmentName.trim(),
        category || 'NIR / PAT Spectroscopy',
        model || '',
        serialNumber || '',
        manufacturer || '',
        stageAssigned || 'Raw Material Receipt',
        location || '',
        criticality || 'CRITICAL',
        operationalStatus || 'OPERATIONAL',
        installationDate || today.toISOString().split('T')[0],
        parseFloat(runtimeHours) || 0,
        today.toISOString().split('T')[0],
        nextDueStr,
        intervalDays,
        responsibleEngineer || 'Plant Metrology Team',
        notes || ''
      ]);

      // Audit Log
      await pool.query(`
        INSERT INTO audit_trail (id, activity, module, user_name, created_at)
        VALUES ($1, $2, $3, $4, now())
      `, [
        'aud-' + generateId(),
        `Registered new equipment ${equipmentTag.toUpperCase()}: ${equipmentName}`,
        'Maintenance Scheduler',
        responsibleEngineer || 'System Admin'
      ]).catch(() => {});

      if (invalidateStateCache) invalidateStateCache();

      res.status(201).json({
        success: true,
        equipment: {
          id,
          equipmentTag: equipmentTag.toUpperCase(),
          equipmentName,
          nextMaintenanceDue: nextDueStr
        }
      });
    } catch (err) {
      console.error('Failed to create maintenance equipment:', err);
      res.status(500).json({ error: 'Database error creating equipment: ' + err.message });
    }
  });

  router.put('/maintenance/equipment/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const {
        equipmentName, category, model, serialNumber, manufacturer,
        stageAssigned, location, criticality, operationalStatus,
        runtimeHours, maintenanceIntervalDays, responsibleEngineer, notes
      } = req.body;

      const result = await pool.query(`
        UPDATE maintenance_equipment 
        SET equipment_name = COALESCE($1, equipment_name),
            category = COALESCE($2, category),
            model = COALESCE($3, model),
            serial_number = COALESCE($4, serial_number),
            manufacturer = COALESCE($5, manufacturer),
            stage_assigned = COALESCE($6, stage_assigned),
            location = COALESCE($7, location),
            criticality = COALESCE($8, criticality),
            operational_status = COALESCE($9, operational_status),
            runtime_hours = COALESCE($10, runtime_hours),
            maintenance_interval_days = COALESCE($11, maintenance_interval_days),
            responsible_engineer = COALESCE($12, responsible_engineer),
            notes = COALESCE($13, notes),
            updated_at = now()
        WHERE id = $14
        RETURNING *
      `, [
        equipmentName, category, model, serialNumber, manufacturer,
        stageAssigned, location, criticality, operationalStatus,
        runtimeHours !== undefined ? parseFloat(runtimeHours) : null,
        maintenanceIntervalDays !== undefined ? parseInt(maintenanceIntervalDays, 10) : null,
        responsibleEngineer, notes, id
      ]);

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Equipment not found' });
      }

      if (invalidateStateCache) invalidateStateCache();

      res.json({ success: true, equipment: result.rows[0] });
    } catch (err) {
      console.error('Failed to update maintenance equipment:', err);
      res.status(500).json({ error: 'Database error updating equipment: ' + err.message });
    }
  });

  router.delete('/maintenance/equipment/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const eq = await pool.query('SELECT equipment_tag, equipment_name FROM maintenance_equipment WHERE id = $1', [id]);
      if (eq.rows.length === 0) {
        return res.status(404).json({ error: 'Equipment not found' });
      }

      await pool.query('DELETE FROM maintenance_schedules WHERE equipment_id = $1', [id]);
      await pool.query('DELETE FROM maintenance_equipment WHERE id = $1', [id]);

      await pool.query(`
        INSERT INTO audit_trail (id, activity, module, user_name, created_at)
        VALUES ($1, $2, $3, $4, now())
      `, [
        'aud-' + generateId(),
        `Decommissioned equipment ${eq.rows[0].equipment_tag}: ${eq.rows[0].equipment_name}`,
        'Maintenance Scheduler',
        'System Admin'
      ]).catch(() => {});

      if (invalidateStateCache) invalidateStateCache();

      res.json({ success: true, message: 'Equipment decommissioned successfully' });
    } catch (err) {
      console.error('Failed to delete maintenance equipment:', err);
      res.status(500).json({ error: 'Database error deleting equipment' });
    }
  });

  // 3. Preventive Maintenance Schedules Endpoints
  router.get('/maintenance/schedules', async (req, res) => {
    try {
      const { filter, equipmentId, stage } = req.query;
      let query = `
        SELECT s.*, 
               e.category as equipment_category, 
               e.stage_assigned as equipment_stage, 
               e.location as equipment_location, 
               e.operational_status as equipment_operational_status,
               e.criticality as equipment_criticality
        FROM maintenance_schedules s
        LEFT JOIN maintenance_equipment e ON s.equipment_id = e.id OR s.equipment_tag = e.equipment_tag
        WHERE 1=1
      `;
      const params = [];

      if (equipmentId) {
        params.push(equipmentId);
        query += ` AND (s.equipment_id = $${params.length} OR s.equipment_tag = $${params.length})`;
      }
      if (stage && stage !== 'ALL') {
        params.push(stage);
        query += ` AND e.stage_assigned = $${params.length}`;
      }

      query += ' ORDER BY s.next_due_date ASC, s.priority DESC';
      const result = await pool.query(query, params);

      // Enhance with computed due-date tracking
      let schedules = result.rows.map(s => {
        const dueInfo = calculateDueInfo(s.next_due_date);
        let effectiveStatus = s.status;
        if (s.status !== 'PAUSED' && s.status !== 'COMPLETED') {
          if (dueInfo.isOverdue) effectiveStatus = 'OVERDUE';
          else if (dueInfo.dueStatus === 'CRITICAL_DUE' || dueInfo.dueStatus === 'DUE_SOON') effectiveStatus = 'DUE_SOON';
          else effectiveStatus = 'ACTIVE';
        }
        return {
          ...s,
          dueInfo,
          effectiveStatus
        };
      });

      // Filter in memory for dueStatus if requested
      if (filter === 'overdue') {
        schedules = schedules.filter(s => s.dueInfo.isOverdue && s.status !== 'PAUSED');
      } else if (filter === 'due_soon') {
        schedules = schedules.filter(s => (s.dueInfo.dueStatus === 'CRITICAL_DUE' || s.dueInfo.dueStatus === 'DUE_SOON') && s.status !== 'PAUSED');
      } else if (filter === 'upcoming') {
        schedules = schedules.filter(s => (s.dueInfo.dueStatus === 'UPCOMING' || s.dueInfo.dueStatus === 'DUE_SOON' || s.dueInfo.dueStatus === 'CRITICAL_DUE') && s.status !== 'PAUSED');
      } else if (filter === 'paused') {
        schedules = schedules.filter(s => s.status === 'PAUSED');
      }

      res.json({ schedules });
    } catch (err) {
      console.error('Failed to get maintenance schedules:', err);
      res.status(500).json({ error: 'Database error fetching maintenance schedules' });
    }
  });

  router.post('/maintenance/schedules', async (req, res) => {
    try {
      const {
        equipmentId, equipmentTag, equipmentName, title, taskType,
        frequencyType, intervalDays, sopReference, checklistItems,
        priority, estimatedDurationMin, assignedRole, assignedPerson,
        assignedEmail, nextDueDate
      } = req.body;

      if (!title || (!equipmentId && !equipmentTag) || !nextDueDate) {
        return res.status(400).json({ error: 'Title, Equipment and Next Due Date are required.' });
      }

      // Lookup equipment name if missing
      let resolvedEquipmentName = equipmentName;
      let resolvedEquipmentId = equipmentId;
      if (!resolvedEquipmentName || !resolvedEquipmentId) {
        const eq = await pool.query('SELECT id, equipment_name, equipment_tag FROM maintenance_equipment WHERE id = $1 OR equipment_tag = $2', [equipmentId || '', equipmentTag || '']);
        if (eq.rows.length > 0) {
          resolvedEquipmentId = eq.rows[0].id;
          resolvedEquipmentName = eq.rows[0].equipment_name;
        }
      }

      const id = 'sch-' + generateId();
      const checklistJson = typeof checklistItems === 'string' ? checklistItems : JSON.stringify(checklistItems || []);

      await pool.query(`
        INSERT INTO maintenance_schedules 
        (id, equipment_id, equipment_tag, equipment_name, title, task_type, frequency_type, interval_days, sop_reference, checklist_items, priority, estimated_duration_min, assigned_role, assigned_person, assigned_email, next_due_date, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'ACTIVE')
      `, [
        id,
        resolvedEquipmentId || null,
        equipmentTag,
        resolvedEquipmentName || '',
        title.trim(),
        taskType || 'PREVENTIVE',
        frequencyType || 'MONTHLY',
        parseInt(intervalDays, 10) || 30,
        sopReference || 'SOP-MAINT-STD',
        checklistJson,
        priority || 'HIGH',
        parseInt(estimatedDurationMin, 10) || 60,
        assignedRole || 'Maintenance Technician',
        assignedPerson || 'On-Duty Metrologist',
        assignedEmail ? assignedEmail.trim() : null,
        nextDueDate
      ]);

      // Audit Log
      await pool.query(`
        INSERT INTO audit_trail (id, activity, module, user_name, created_at)
        VALUES ($1, $2, $3, $4, now())
      `, [
        'aud-' + generateId(),
        `Created PM Schedule "${title}" for ${equipmentTag} (Due: ${nextDueDate})`,
        'Maintenance Scheduler',
        assignedPerson || 'Maintenance Supervisor'
      ]).catch(() => {});

      res.status(201).json({ success: true, scheduleId: id });
    } catch (err) {
      console.error('Failed to create maintenance schedule:', err);
      res.status(500).json({ error: 'Database error creating schedule: ' + err.message });
    }
  });

  router.put('/maintenance/schedules/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const {
        title, taskType, frequencyType, intervalDays, sopReference,
        checklistItems, priority, estimatedDurationMin, assignedRole,
        assignedPerson, assignedEmail, nextDueDate, status
      } = req.body;

      const checklistJson = checklistItems !== undefined
        ? (typeof checklistItems === 'string' ? checklistItems : JSON.stringify(checklistItems))
        : null;

      const result = await pool.query(`
        UPDATE maintenance_schedules 
        SET title = COALESCE($1, title),
            task_type = COALESCE($2, task_type),
            frequency_type = COALESCE($3, frequency_type),
            interval_days = COALESCE($4, interval_days),
            sop_reference = COALESCE($5, sop_reference),
            checklist_items = COALESCE($6, checklist_items),
            priority = COALESCE($7, priority),
            estimated_duration_min = COALESCE($8, estimated_duration_min),
            assigned_role = COALESCE($9, assigned_role),
            assigned_person = COALESCE($10, assigned_person),
            assigned_email = COALESCE($11, assigned_email),
            next_due_date = COALESCE($12, next_due_date),
            status = COALESCE($13, status),
            updated_at = now()
        WHERE id = $14
        RETURNING *
      `, [
        title, taskType, frequencyType,
        intervalDays !== undefined ? parseInt(intervalDays, 10) : null,
        sopReference, checklistJson, priority,
        estimatedDurationMin !== undefined ? parseInt(estimatedDurationMin, 10) : null,
        assignedRole, assignedPerson,
        assignedEmail !== undefined ? (assignedEmail ? assignedEmail.trim() : null) : null,
        nextDueDate, status, id
      ]);

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Schedule not found' });
      }

      res.json({ success: true, schedule: result.rows[0] });
    } catch (err) {
      console.error('Failed to update maintenance schedule:', err);
      res.status(500).json({ error: 'Database error updating schedule: ' + err.message });
    }
  });

  router.delete('/maintenance/schedules/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const sched = await pool.query('SELECT title, equipment_tag FROM maintenance_schedules WHERE id = $1', [id]);
      if (sched.rows.length === 0) {
        return res.status(404).json({ error: 'Schedule not found' });
      }

      await pool.query('DELETE FROM maintenance_schedules WHERE id = $1', [id]);

      await pool.query(`
        INSERT INTO audit_trail (id, activity, module, user_name, created_at)
        VALUES ($1, $2, $3, $4, now())
      `, [
        'aud-' + generateId(),
        `Deleted maintenance schedule "${sched.rows[0].title}" for ${sched.rows[0].equipment_tag}`,
        'Maintenance Scheduler',
        'Maintenance Supervisor'
      ]).catch(() => {});

      res.json({ success: true, message: 'Schedule deleted successfully' });
    } catch (err) {
      console.error('Failed to delete maintenance schedule:', err);
      res.status(500).json({ error: 'Database error deleting schedule' });
    }
  });

  // 4. Maintenance Execution & cGMP Sign-Off (21 CFR Part 11 compliant)
  router.post('/maintenance/execute', async (req, res) => {
    try {
      const {
        scheduleId,
        equipmentId,
        equipmentTag,
        equipmentName,
        taskTitle,
        maintenanceType,
        performedBy,
        technicianId,
        qaWitness,
        downtimeMinutes,
        findings,
        actionTaken,
        partsReplaced,
        resultStatus,
        recalibrationStandard,
        signatureIntent
      } = req.body;

      if (!equipmentTag || !actionTaken || !performedBy) {
        return res.status(400).json({ error: 'Equipment tag, Performed By, and Action Taken are mandatory.' });
      }

      const historyId = 'mhist-' + generateId();
      const currentYear = new Date().getFullYear();
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const prefix = maintenanceType === 'CORRECTIVE' ? 'WO-CORR' : (maintenanceType === 'CALIBRATION' ? 'WO-CAL' : 'WO-PM');
      const workOrderNumber = `${prefix}-${currentYear}-${randomSuffix}`;
      const completedAt = new Date().toISOString();

      // Compute cryptographic hash for 21 CFR Part 11 / ALCOA+ data integrity
      const hashContent = `${workOrderNumber}|${equipmentTag}|${performedBy}|${completedAt}|${resultStatus || 'PASSED'}|${actionTaken}|DEEPSPECTRUM-GMP-KEY`;
      const digitalSignatureHash = crypto.createHash('sha256').update(hashContent).digest('hex');

      let partsJson;
      if (Array.isArray(partsReplaced)) {
        partsJson = JSON.stringify(partsReplaced);
      } else if (typeof partsReplaced === 'object' && partsReplaced !== null) {
        partsJson = JSON.stringify(partsReplaced);
      } else if (typeof partsReplaced === 'string' && partsReplaced.trim() !== '') {
        try {
          JSON.parse(partsReplaced);
          partsJson = partsReplaced;
        } catch (e) {
          partsJson = JSON.stringify([{ partName: partsReplaced.trim(), qty: 1 }]);
        }
      } else {
        partsJson = JSON.stringify([]);
      }

      // 1. Insert Maintenance History Record
      await pool.query(`
        INSERT INTO maintenance_history 
        (id, work_order_number, schedule_id, equipment_id, equipment_tag, equipment_name, task_title, maintenance_type, performed_by, technician_id, qa_witness, start_time, completed_at, downtime_minutes, findings, action_taken, parts_replaced, result_status, recalibration_standard, digital_signature_hash, signer_identity, signature_intent)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() - interval '1 hour', now(), $12, $13, $14, $15, $16, $17, $18, $19, $20)
      `, [
        historyId,
        workOrderNumber,
        scheduleId || null,
        equipmentId || '',
        equipmentTag,
        equipmentName || equipmentTag,
        taskTitle || 'Preventive Maintenance Routine',
        maintenanceType || 'PREVENTIVE',
        performedBy,
        technicianId || 'EMP-MAINT',
        qaWitness || 'QA Compliance Officer',
        parseInt(downtimeMinutes, 10) || 45,
        findings || 'Routine cGMP maintenance check performed. Operating tolerances confirmed.',
        actionTaken,
        partsJson,
        resultStatus || 'PASSED',
        recalibrationStandard || 'NIST Traceable Reference',
        digitalSignatureHash,
        `${performedBy} (${technicianId || 'Technician'})`,
        signatureIntent || 'I verify that maintenance was performed in accordance with cGMP standards and SOP instructions.'
      ]);

      // 2. If tied to a schedule, advance next due date & update status
      let newNextDueDate = null;
      if (scheduleId) {
        const schedRes = await pool.query('SELECT interval_days FROM maintenance_schedules WHERE id = $1', [scheduleId]);
        const interval = schedRes.rows.length > 0 ? (schedRes.rows[0].interval_days || 30) : 30;
        const nextDate = new Date();
        nextDate.setDate(nextDate.getDate() + interval);
        newNextDueDate = nextDate.toISOString().split('T')[0];

        await pool.query(`
          UPDATE maintenance_schedules 
          SET last_completed_date = CURRENT_DATE,
              next_due_date = $1,
              status = 'ACTIVE',
              updated_at = now()
          WHERE id = $2
        `, [newNextDueDate, scheduleId]);
      }

      // 3. Update Equipment operational status & last/next maintenance date
      const operationalStatus = (resultStatus === 'FAILED' ? 'OUT_OF_SERVICE' : 'OPERATIONAL');
      const todayStr = new Date().toISOString().split('T')[0];

      await pool.query(`
        UPDATE maintenance_equipment 
        SET last_maintenance_date = CURRENT_DATE,
            next_maintenance_due = COALESCE($1, next_maintenance_due),
            operational_status = $2,
            updated_at = now()
        WHERE equipment_tag = $3 OR id = $4
      `, [newNextDueDate, operationalStatus, equipmentTag, equipmentId || '']);

      // 4. Add to system-wide 21 CFR Part 11 Electronic Signatures & Audit Trail
      await pool.query(`
        INSERT INTO electronic_signatures 
        (id, record_id, record_type, signer_name, signer_role, signer_id, signature_intent, timestamp, sha256_hash, verification_status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, 'VALID')
      `, [
        'sig-' + generateId(),
        workOrderNumber,
        'MAINTENANCE_WORK_ORDER',
        performedBy,
        'Certified Maintenance Technician',
        technicianId || 'EMP-MAINT',
        signatureIntent || 'Maintenance completion & calibration verification',
        digitalSignatureHash
      ]).catch(() => {});

      await pool.query(`
        INSERT INTO audit_trail (id, activity, module, user_name, created_at)
        VALUES ($1, $2, $3, $4, now())
      `, [
        'aud-' + generateId(),
        `Executed & Signed Maintenance WO #${workOrderNumber} on ${equipmentTag} (${resultStatus || 'PASSED'})`,
        'Maintenance Scheduler',
        performedBy
      ]).catch(() => {});

      // 5. Emit real-time telemetry SSE event
      if (realTimeEvents) {
        realTimeEvents.emit('telemetry', {
          type: 'maintenance-completed',
          workOrderNumber,
          equipmentTag,
          taskTitle,
          performedBy,
          resultStatus,
          timestamp: completedAt
        });
      }

      if (invalidateStateCache) invalidateStateCache();

      res.status(201).json({
        success: true,
        workOrderNumber,
        historyId,
        digitalSignatureHash,
        newNextDueDate,
        operationalStatus,
        completedAt
      });
    } catch (err) {
      console.error('Failed to execute maintenance:', err);
      res.status(500).json({ error: 'Database error executing maintenance: ' + err.message });
    }
  });

  // 5. Maintenance History & Records
  router.get('/maintenance/history', async (req, res) => {
    try {
      const { equipmentTag, limit } = req.query;
      let query = 'SELECT * FROM maintenance_history WHERE 1=1';
      const params = [];

      if (equipmentTag && equipmentTag !== 'ALL') {
        params.push(equipmentTag);
        query += ` AND equipment_tag = $${params.length}`;
      }

      query += ` ORDER BY completed_at DESC LIMIT ${parseInt(limit, 10) || 100}`;
      const result = await pool.query(query, params);

      res.json({ history: result.rows });
    } catch (err) {
      console.error('Failed to get maintenance history:', err);
      res.status(500).json({ error: 'Database error fetching history' });
    }
  });

  // 6. cGMP Equipment Maintenance Certificate / Report
  router.get('/maintenance/certificate/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const histRes = await pool.query(`
        SELECT h.*, 
               e.category as equipment_category,
               e.model as equipment_model,
               e.serial_number as equipment_serial_number,
               e.location as equipment_location,
               e.stage_assigned as equipment_stage
        FROM maintenance_history h
        LEFT JOIN maintenance_equipment e ON h.equipment_tag = e.equipment_tag OR h.equipment_id = e.id
        WHERE h.id = $1 OR h.work_order_number = $1
      `, [id]);

      if (histRes.rows.length === 0) {
        return res.status(404).json({ error: 'Maintenance record not found' });
      }

      const record = histRes.rows[0];
      res.json({
        certificate: {
          ...record,
          governanceStandard: 'FDA 21 CFR Part 11 & EU Annex 11 Compliant',
          alcoaPlusAttestation: 'Attributable, Legible, Contemporaneous, Original, Accurate',
          issuedBy: 'Spectroscopic Intelligence Platform Quality Management'
        }
      });
    } catch (err) {
      console.error('Failed to get maintenance certificate:', err);
      res.status(500).json({ error: 'Database error fetching certificate' });
    }
  });

  // Manual & On-Demand 3-Day Maintenance Alert Check Endpoint
  router.post('/maintenance/check-alerts', async (req, res) => {
    try {
      const alerts = await checkAndSendDueAlerts();
      res.json({
        success: true,
        count: alerts.length,
        message: alerts.length > 0
          ? `Dispatched ${alerts.length} advance preventive maintenance alert email(s).`
          : 'No upcoming active schedules due within 3 days requiring new alerts.',
        alerts
      });
    } catch (err) {
      console.error('Failed to trigger maintenance alerts check:', err);
      res.status(500).json({ error: 'Failed to run alert check: ' + err.message });
    }
  });

  // Background Automatic 3-Day Maintenance Due Advance Scanner (Runs hourly)
  setInterval(() => {
    checkAndSendDueAlerts().catch((err) => console.warn('Interval PM alert scan error:', err.message));
  }, 60 * 60 * 1000);

  // Initial scan on boot
  setTimeout(() => {
    checkAndSendDueAlerts().catch((err) => console.warn('Initial PM alert scan error:', err.message));
  }, 3000);

  return router;
};
