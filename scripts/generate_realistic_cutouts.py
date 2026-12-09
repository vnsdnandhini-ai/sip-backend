import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

out_dir = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\assets\specimens"
os.makedirs(out_dir, exist_ok=True)

# -------------------------------------------------------------
# 1. REALISTIC PEANUTS (Pods & Kernels)
# -------------------------------------------------------------
def generate_peanut_healthy():
    # Size 160x100
    w, h = 180, 110
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Load from user_raw_camera_frame.jpg or real_conveyor_peanuts_raw.jpg if available
    user_frame = r"c:\Users\sri kanisha engineer\Desktop\sip-platform-v2\frontend\assets\real_conveyor_peanuts_raw.jpg"
    base_tex = None
    if os.path.exists(user_frame):
        raw = Image.open(user_frame)
        # Crop a nice peanut region
        base_tex = raw.crop((120, 140, 300, 250)).resize((w, h)).convert("RGBA")

    # Double-lobed peanut pod silhouette mask
    mask = Image.new("L", (w, h), 0)
    m_draw = ImageDraw.Draw(mask)
    # Left lobe
    m_draw.ellipse([20, 20, 110, 90], fill=255)
    # Right lobe
    m_draw.ellipse([70, 25, 160, 85], fill=255)
    # Waist bridge
    m_draw.polygon([(65, 26), (115, 28), (110, 86), (65, 84)], fill=255)
    # Pointed beak tip
    m_draw.polygon([(155, 48), (175, 55), (155, 62)], fill=255)
    # Stem attachment
    m_draw.polygon([(25, 50), (12, 54), (25, 58)], fill=255)

    mask = mask.filter(ImageFilter.GaussianBlur(1.2))

    if base_tex:
        # Blend peanut texture
        peanut = base_tex.copy()
        # Enhance contrast and warmth for golden shell
        enh = ImageEnhance.Color(peanut)
        peanut = enh.enhance(1.3)
        enh = ImageEnhance.Contrast(peanut)
        peanut = enh.enhance(1.2)
        peanut.putalpha(mask)
    else:
        # Procedural peanut pod
        peanut = Image.new("RGBA", (w, h), (196, 154, 98, 255))
        p_draw = ImageDraw.Draw(peanut)
        # Texture lines / reticulated pod ridges
        for x in range(30, 150, 6):
            p_draw.line([(x, 25), (x + 3, 85)], fill=(165, 120, 70, 180), width=2)
        peanut.putalpha(mask)

    # Add 3D specular highlight and shell reticulation
    hl = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hl_draw = ImageDraw.Draw(hl)
    # Left lobe highlight
    hl_draw.ellipse([38, 28, 85, 50], fill=(255, 235, 195, 75))
    # Right lobe highlight
    hl_draw.ellipse([88, 32, 135, 52], fill=(255, 235, 195, 65))
    hl = hl.filter(ImageFilter.GaussianBlur(3.5))

    peanut = Image.alpha_composite(peanut, hl)
    peanut.save(os.path.join(out_dir, "real_peanut_healthy.png"), "PNG")
    print("Saved real_peanut_healthy.png")

def generate_peanut_defect():
    # Defective peanut with dark fungal mold / aflatoxin rot and cracked pod
    healthy_path = os.path.join(out_dir, "real_peanut_healthy.png")
    peanut = Image.open(healthy_path).convert("RGBA")
    w, h = peanut.size

    # Defect layer (dark necrotic lesions, grey mold sporulation)
    defect = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d_draw = ImageDraw.Draw(defect)

    # Large rot patch on right lobe
    d_draw.ellipse([85, 35, 140, 78], fill=(62, 38, 24, 210))
    # Fungal mold center (greenish-grey Aspergillus)
    d_draw.ellipse([98, 44, 128, 68], fill=(45, 68, 48, 220))
    d_draw.ellipse([104, 50, 120, 62], fill=(85, 110, 80, 180))

    # Crack fissure across waist
    d_draw.line([(68, 30), (74, 52), (70, 70), (76, 85)], fill=(22, 14, 8, 240), width=3)
    d_draw.line([(70, 48), (82, 54)], fill=(22, 14, 8, 220), width=2)

    # Sporadic necrotic speckles
    for pt in [(45, 40), (52, 60), (38, 55), (145, 55), (150, 62)]:
        d_draw.ellipse([pt[0]-4, pt[1]-4, pt[0]+4, pt[1]+4], fill=(50, 30, 18, 200))

    defect = defect.filter(ImageFilter.GaussianBlur(1.8))
    peanut = Image.alpha_composite(peanut, defect)
    peanut.save(os.path.join(out_dir, "real_peanut_defect.png"), "PNG")
    print("Saved real_peanut_defect.png")

# -------------------------------------------------------------
# 2. REALISTIC NUTS (Golden Almond & Cashew Cotyledon)
# -------------------------------------------------------------
def generate_nuts():
    # Healthy Golden Almond
    w, h = 170, 105
    mask = Image.new("L", (w, h), 0)
    m_draw = ImageDraw.Draw(mask)
    # Tapered teardrop almond shape
    points = [
        (20, 52), (35, 30), (65, 20), (105, 22), (140, 35),
        (160, 52), (140, 70), (105, 82), (65, 84), (35, 74)
    ]
    m_draw.polygon(points, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.2))

    # Almond body gradient & striated texture
    almond = Image.new("RGBA", (w, h), (188, 126, 68, 255))
    a_draw = ImageDraw.Draw(almond)
    # Fine striations along length
    for y in range(25, 82, 3):
        a_draw.line([(30, y), (150, y + int(math.sin(y*0.2)*2))], fill=(156, 96, 46, 170), width=1)
    # Edge shadow
    a_draw.line([(30, 80), (100, 82), (145, 68)], fill=(120, 70, 30, 140), width=4)
    # Highlight spine
    hl = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hl_draw = ImageDraw.Draw(hl)
    hl_draw.ellipse([50, 32, 120, 52], fill=(235, 188, 138, 110))
    hl = hl.filter(ImageFilter.GaussianBlur(4.0))

    almond.putalpha(mask)
    almond = Image.alpha_composite(almond, hl)
    almond.save(os.path.join(out_dir, "real_nut_healthy.png"), "PNG")
    print("Saved real_nut_healthy.png")

    # Defect Nut (Insect bored hole, dark bitter shrivel / rancidity rot)
    defect_almond = almond.copy()
    d_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d_draw = ImageDraw.Draw(d_layer)
    # Insect boring hole
    d_draw.ellipse([88, 46, 102, 60], fill=(20, 10, 5, 255))
    d_draw.ellipse([86, 44, 104, 62], outline=(110, 55, 25, 220), width=2)
    # Shriveled sunken necrotic end
    d_draw.polygon([(125, 38), (155, 52), (130, 68), (115, 55)], fill=(45, 25, 15, 220))
    # Surface discoloration mold
    d_draw.ellipse([45, 38, 75, 65], fill=(95, 75, 45, 180))
    d_layer = d_layer.filter(ImageFilter.GaussianBlur(1.2))

    defect_almond = Image.alpha_composite(defect_almond, d_layer)
    defect_almond.save(os.path.join(out_dir, "real_nut_defect.png"), "PNG")
    print("Saved real_nut_defect.png")

# -------------------------------------------------------------
# 3. REALISTIC LEAVES (Tulsi / Medicinal Foliage)
# -------------------------------------------------------------
def generate_leaves():
    w, h = 180, 130
    mask = Image.new("L", (w, h), 0)
    m_draw = ImageDraw.Draw(mask)
    # Organic ovate leaf with serrations & petiole stem
    # Petiole stem
    m_draw.line([(12, 65), (35, 65)], fill=255, width=5)
    # Leaf blade polygon
    leaf_pts = [
        (35, 65), (55, 38), (85, 24), (120, 28), (150, 48), (170, 65),
        (150, 82), (120, 102), (85, 106), (55, 92)
    ]
    m_draw.polygon(leaf_pts, fill=255)
    # Soft serrations
    for x in range(50, 155, 10):
        m_draw.polygon([(x, 30), (x+5, 23), (x+8, 30)], fill=255)
        m_draw.polygon([(x, 100), (x+5, 107), (x+8, 100)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(1.2))

    # Leaf body with natural green gradient & venation
    leaf = Image.new("RGBA", (w, h), (46, 125, 50, 255))
    l_draw = ImageDraw.Draw(leaf)
    # Midrib central vein
    l_draw.line([(15, 65), (165, 65)], fill=(110, 185, 95, 230), width=3)
    # Lateral secondary veins
    for vx, ang in [(55, 35), (80, 40), (105, 42), (130, 45)]:
        # Upper veins
        l_draw.line([(vx, 65), (vx + 25, 65 - ang)], fill=(90, 170, 80, 180), width=1)
        # Lower veins
        l_draw.line([(vx, 65), (vx + 25, 65 + ang)], fill=(90, 170, 80, 180), width=1)

    # Translucent cuticle gloss
    gloss = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(gloss)
    g_draw.ellipse([65, 38, 135, 62], fill=(135, 220, 110, 95))
    gloss = gloss.filter(ImageFilter.GaussianBlur(3.5))

    leaf.putalpha(mask)
    leaf = Image.alpha_composite(leaf, gloss)
    leaf.save(os.path.join(out_dir, "real_leaf_healthy.png"), "PNG")
    leaf.save(os.path.join(out_dir, "photorealistic_leaf_healthy.png"), "PNG")
    print("Saved real_leaf_healthy.png")

    # Defect Leaf (Cercospora necrotic spots with chlorotic yellow halo)
    defect_leaf = leaf.copy()
    d_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d_draw = ImageDraw.Draw(d_layer)
    # Large necrotic center spot with chlorotic halo
    d_draw.ellipse([90, 42, 130, 82], fill=(210, 185, 40, 220)) # Yellow halo
    d_draw.ellipse([96, 48, 124, 76], fill=(95, 45, 20, 240))  # Brown necrosis
    d_draw.ellipse([104, 56, 116, 68], fill=(30, 15, 10, 255))  # Dead center hole

    # Scattered Cercospora lesions
    spots = [(60, 50, 12), (75, 78, 14), (135, 60, 10), (145, 52, 8), (55, 80, 10)]
    for sx, sy, sr in spots:
        d_draw.ellipse([sx-sr, sy-sr, sx+sr, sy+sr], fill=(190, 160, 30, 200)) # halo
        d_draw.ellipse([sx-sr+2, sy-sr+2, sx+sr-2, sy+sr-2], fill=(85, 35, 15, 230)) # rot

    d_layer = d_layer.filter(ImageFilter.GaussianBlur(1.2))
    defect_leaf = Image.alpha_composite(defect_leaf, d_layer)
    defect_leaf.save(os.path.join(out_dir, "real_leaf_defect.png"), "PNG")
    defect_leaf.save(os.path.join(out_dir, "photorealistic_leaf_defect.png"), "PNG")
    print("Saved real_leaf_defect.png")

# -------------------------------------------------------------
# 4. REALISTIC MEDICINAL PLANTS & HERBAL STEMS
# -------------------------------------------------------------
def generate_plants():
    # Medicinal herbal sprig (stem with 4 opposing leaves)
    w, h = 200, 140
    sprig = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(sprig)

    # Central botanical stem
    s_draw.line([(20, 70), (180, 70)], fill=(76, 138, 62, 255), width=4)

    # 4 leaves growing off nodes
    def draw_leaflet(cx, cy, ang, scale=1.0, healthy=True):
        lw, lh = int(70 * scale), int(42 * scale)
        sub = Image.new("RGBA", (lw, lh), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sub)
        col = (52, 140, 56, 255) if healthy else (145, 110, 38, 255)
        # Ovate shape
        sd.ellipse([2, 4, lw-2, lh-4], fill=col)
        # Vein
        vcol = (115, 195, 105, 220) if healthy else (185, 150, 60, 220)
        sd.line([(2, lh//2), (lw-2, lh//2)], fill=vcol, width=2)
        # Rotate
        sub = sub.rotate(ang, expand=True, resample=Image.BICUBIC)
        return sub

    # Node 1: Left pair
    l1 = draw_leaflet(0, 0, -35, 0.85, True)
    l2 = draw_leaflet(0, 0, 35, 0.85, True)
    sprig.alpha_composite(l1, (45, 18))
    sprig.alpha_composite(l2, (45, 68))

    # Node 2: Right pair (terminal leaflets)
    l3 = draw_leaflet(0, 0, -25, 1.05, True)
    l4 = draw_leaflet(0, 0, 25, 1.05, True)
    sprig.alpha_composite(l3, (105, 15))
    sprig.alpha_composite(l4, (105, 68))

    # Terminal shoot bud
    s_draw.ellipse([175, 66, 188, 74], fill=(95, 185, 80, 255))

    sprig.save(os.path.join(out_dir, "real_plant_healthy.png"), "PNG")
    print("Saved real_plant_healthy.png")

    # Defect Plant (Wilted / Senescent herbal stem with rust & chlorosis)
    defect_sprig = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ds_draw = ImageDraw.Draw(defect_sprig)
    # Shriveling browned stem
    ds_draw.line([(20, 70), (180, 70)], fill=(95, 70, 35, 255), width=3)

    dl1 = draw_leaflet(0, 0, -45, 0.75, False) # shriveled
    dl2 = draw_leaflet(0, 0, 50, 0.80, False)
    dl3 = draw_leaflet(0, 0, -30, 0.95, False)
    dl4 = draw_leaflet(0, 0, 30, 0.90, False)
    defect_sprig.alpha_composite(dl1, (45, 22))
    defect_sprig.alpha_composite(dl2, (45, 65))
    defect_sprig.alpha_composite(dl3, (105, 20))
    defect_sprig.alpha_composite(dl4, (105, 65))

    # Rust spots
    d_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dld = ImageDraw.Draw(d_layer)
    for pt in [(65, 40), (80, 85), (135, 45), (145, 75), (110, 68)]:
        dld.ellipse([pt[0]-6, pt[1]-6, pt[0]+6, pt[1]+6], fill=(160, 60, 20, 220))
    d_layer = d_layer.filter(ImageFilter.GaussianBlur(1.0))
    defect_sprig = Image.alpha_composite(defect_sprig, d_layer)

    defect_sprig.save(os.path.join(out_dir, "real_plant_defect.png"), "PNG")
    print("Saved real_plant_defect.png")

# -------------------------------------------------------------
# 5. REALISTIC SEEDS & GRAINS (Flax / Mustard / Cumin)
# -------------------------------------------------------------
def generate_seeds():
    w, h = 150, 95
    # Seed cluster (clean golden flax & mustard seeds)
    seeds = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(seeds)

    # Multiple organic seeds scattered naturally
    np.random.seed(42)
    for _ in range(28):
        sx = np.random.randint(25, 125)
        sy = np.random.randint(20, 75)
        sw = np.random.randint(12, 18)
        sh = np.random.randint(8, 12)
        ang = np.random.randint(-60, 60)

        seed_im = Image.new("RGBA", (sw*2, sh*2), (0,0,0,0))
        sd = ImageDraw.Draw(seed_im)
        sd.ellipse([2, 2, sw*2-4, sh*2-4], fill=(178, 112, 45, 255))
        sd.ellipse([4, 4, sw, sh], fill=(225, 170, 95, 180)) # gloss
        seed_im = seed_im.rotate(ang, expand=True, resample=Image.BICUBIC)
        seeds.alpha_composite(seed_im, (sx, sy))

    seeds.save(os.path.join(out_dir, "real_seeds_healthy.png"), "PNG")
    print("Saved real_seeds_healthy.png")

    # Defect seeds (blackened fungus / weed seeds / chaff debris)
    defect_seeds = seeds.copy()
    d_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dd = ImageDraw.Draw(d_layer)
    # Dark smut fungi and foreign debris
    for _ in range(12):
        bx = np.random.randint(30, 120)
        by = np.random.randint(25, 70)
        bw = np.random.randint(10, 16)
        bh = np.random.randint(7, 12)
        dd.ellipse([bx, by, bx+bw, by+bh], fill=(30, 20, 15, 240))
        dd.ellipse([bx+2, by+2, bx+bw-2, by+bh-2], fill=(65, 40, 25, 220))
    # Chaff twig
    dd.line([(35, 45), (75, 52)], fill=(110, 85, 45, 230), width=3)
    d_layer = d_layer.filter(ImageFilter.GaussianBlur(0.8))
    defect_seeds = Image.alpha_composite(defect_seeds, d_layer)
    defect_seeds.save(os.path.join(out_dir, "real_seeds_defect.png"), "PNG")
    print("Saved real_seeds_defect.png")

if __name__ == "__main__":
    generate_peanut_healthy()
    generate_peanut_defect()
    generate_nuts()
    generate_leaves()
    generate_plants()
    generate_seeds()
    print("ALL 5 CATEGORIES OF PHOTOREALISTIC SPECIMEN CUTOUTS CREATED SUCCESSFULLY!")
