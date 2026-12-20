#!/usr/bin/env python3
"""Build the complete unit database for RWX-pen from the ORIGINAL repository data.

Outputs:
  src/units_gen.h   -- UNIT_SPECS[] for every original unit (121 ini + 23 Java built-ins)
  cache/units.json  -- same data + sprite paths (consumed by pack_assets.py)
"""
import os, re, glob, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC  = os.path.join(ROOT, "cache", "rwx_full")

def parse(p):
    d = {}; sec = None
    for l in open(p, encoding='utf-8', errors='ignore'):
        l = l.strip()
        if not l or l[0] in '#;': continue
        m = re.match(r'^\[(.*)\]$', l)
        if m: sec = m.group(1); d.setdefault(sec, {}); continue
        m = re.match(r'^([^:]+):(.*)$', l)
        if m and sec: d[sec][m.group(1).strip()] = m.group(2).strip()
    return d

def apply_copy_from_section(d):
    """original CustomUnitConfigParser.applyCopyFromSection():
       [section] @copyFromSection : a,b  -> copy keys from sections a and b
       (reverse order), and follow their own @copyFromSection recursively."""
    for sec in list(d.keys()):
        chain = d[sec].get('@copyFromSection', '').strip()
        if not chain: continue
        names = [x.strip() for x in chain.split(',') if x.strip()]
        for nm in reversed(names):                     # original: reverse the list
            tgt = d.get(nm)
            if not tgt: continue
            for k, v in tgt.items():
                d[sec].setdefault(k, v)
            sub = tgt.get('@copyFromSection', '').strip()   # recurse (depth-limited)
            if sub:
                for nm2 in reversed([x.strip() for x in sub.split(',') if x.strip()]):
                    t2 = d.get(nm2)
                    if t2:
                        for k, v in t2.items():
                            d[sec].setdefault(k, v)
    return d

def res(p, depth=0):
    if depth > 10 or not os.path.exists(p): return {}
    d = parse(p); cf = d.get('core', {}).get('copyFrom'); b = {}
    if cf: b = res(os.path.join(os.path.dirname(p), cf), depth + 1)
    for s, v in d.items(): b.setdefault(s, {}).update(v)
    return apply_copy_from_section(b)

def num(v, default=0.0):
    s = str(v if v is not None else '').strip()
    if not s: return default
    s = s.replace('${', '').replace('}', '')
    try: return float(re.sub(r'[a-zA-Z %]+$', '', s))
    except: return default

def frames(v, default=50.0):
    s = str(v or '').strip()
    if s.endswith('s'):
        try: return float(s[:-1]) * 60.0
        except: return default
    return num(s, default)

# Java built-ins whose ini has `overrideAndReplace` (so ini wins, but the Java unit
# supplies sprite names only when no ini image exists) -- not used here.

JAVA = [
    # key, label, sprite file (drawable), turret, price, bs, rng, dmg, sd, rad, tech, hp, isb, mv, mtype, air
    ('commandCenter', '指挥中心', 'base.png', '', 3000, 0.0005, 280, 70, 70, 30, 0, 4000, 1, 0.0, 'NONE', 0),  # income 18 fixed below
    ('landFactory', '陆军工厂', 'land_factory_front.png', '', 700, 0.001, 0, 0, 50, 30, 1, 1200, 1, 0.0, 'NONE', 0),
    ('airFactory', '空军基地', 'air_factory.png', '', 1000, 0.001, 0, 0, 50, 30, 1, 1000, 1, 0.0, 'NONE', 0),
    ('seaFactory', '海军基地', 'sea_factory.png', '', 1000, 0.0007, 0, 0, 50, 45, 1, 1000, 1, 0.0, 'NONE', 0),
    ('builder', '建造者', 'builder.png', '', 500, 0.002, 100, 30, 30, 10, 1, 170, 0, 0.8, 'LAND', 0),
    ('hoverTank', '悬浮坦克', 'hover_tank.png', '', 450, 0.002, 140, 23, 90, 7, 1, 150, 0, 1.0, 'LAND', 0),
    ('gunShip', '武装直升机', 'gunship.png', '', 800, 0.001, 140, 35, 40, 15, 2, 260, 0, 1.2, 'AIR', 0),
    ('missileShip', '导弹舰', 'scout_ship.png', '', 900, 0.001, 200, 62, 170, 15, 2, 350, 0, 1.2, 'WATER', 0),
    ('gunBoat', '机枪艇', 'gun_boat.png', '', 300, 0.005, 120, 12, 60, 12, 1, 170, 0, 1.5, 'WATER', 0),
    ('megaTank', '超级坦克', 'mega_tank.png', 'mega_tank_turret.png', 800, 0.0015, 140, 0, 70, 12, 2, 550, 0, 0.8, 'LAND', 0),
    ('hovercraft', '登陆艇', 'hovercraft.png', '', 600, 0.003, 100, 30, 60, 15, 1, 450, 0, 0.9, 'HOVER', 0),
    ('battleShip', '战列舰', 'battle_ship_t2.png', 'battle_ship_t2_turret.png', 1500, 0.001, 240, 65, 100, 20, 2, 1200, 0, 0.8, 'WATER', 0),
    ('tankDestroyer', '坦克杀手', 'tank2.png', 'tank2_turret.png', 800, 0.003, 150, 0, 70, 11, 2, 350, 0, 1.0, 'LAND', 0),
    ('heavyTank', '重型坦克', 'heavy_tank.png', 'heavy_tank_turret.png', 800, 0.0011, 160, 50, 70, 15, 2, 600, 0, 0.8, 'LAND', 0),
    ('heavyHoverTank', '重型气垫坦克', 'heavy_hover_tank.png', '', 1000, 0.001, 160, 40, 75, 11, 2, 450, 0, 0.7, 'LAND', 0),
    ('laserDefence', '激光防御塔', 'laser_defence.png', '', 1200, 0.001, 200, 30, 60, 19, 1, 500, 1, 0.0, 'NONE', 0),
    ('dropship', '运输机', 'dropship.png', '', 800, 0.001, 140, 0, 40, 20, 2, 500, 0, 2.3, 'AIR', 0),
    ('repairbay', '修复湾', 'repair_bay.png', '', 1500, 0.001, 0, 0, 50, 30, 1, 1000, 1, 0.0, 'NONE', 0),
    ('experimentalLandFactory', '实验工厂', 'experimental_unit_factory_front.png', '', 11000, 0.00035, 0, 0, 50, 55, 2, 3200, 1, 0.0, 'NONE', 0),
    ('attackSubmarine', '潜水艇', 'attack_submarine.png', '', 800, 0.001, 200, 40, 100, 15, 2, 260, 0, 1.0, 'WATER', 0),
    ('builderShip', '海上建造者', 'builder_ship.png', 'builder_ship_turret.png', 500, 0.001, 240, 0, 100, 13, 1, 500, 0, 0.8, 'WATER', 0),
    ('amphibiousJet', '两栖喷气机', 'amphibious_jet.png', '', 2000, 0.001, 170, 0, 110, 12, 2, 530, 0, 1.4, 'AIR', 0),
    ('experimentalHoverTank', '概念型悬浮坦克', 'experimental_hovertank.png', 'experimental_hovertank_turret.png', 21000, 0.0002, 180, 120, 60, 30, 3, 3500, 0, 0.6, 'HOVER', 0),
]

MT = {'NONE': 0, 'LAND': 1, 'AIR': 2, 'WATER': 3, 'HOVER': 4, 'OVER_CLIFF': 5, 'OVER_CLIFF_WATER': 6}

def collect():
    rows = []
    for p in sorted(glob.glob(os.path.join(SRC, 'assets', 'units', '**', '*.ini'), recursive=True)):
        raw = parse(p)
        if raw.get('core', {}).get('dont_load', '').lower() == 'true': continue
        d = res(p); c = d.get('core', {}); a = d.get('attack', {}); g = d.get('graphics', {}); m = d.get('movement', {})
        img = g.get('image', ''); timg = g.get('image_turret', ''); bimg = g.get('image_back', '')
        if timg in ('NONE', 'None'): timg = ''
        if bimg in ('NONE', 'None'): bimg = ''
        def resolve(nm):
            if not nm or nm in ('NONE', 'None'): return ''
            if nm.startswith('SHARED:'):
                return os.path.join(SRC, 'assets', 'units', 'shared', nm[len('SHARED:'):])
            if ':' in nm: return ''
            return os.path.join(os.path.dirname(p), nm)
        bp = resolve(img); tp = resolve(timg); backp = resolve(bimg)
        dmg = 0.0; admg = 0.0; arad = 0.0
        for sec, vals in d.items():
            if sec.startswith('projectile'):
                dmg = num(vals.get('directDamage') or 0)
                admg = num(vals.get('areaDamage') or 0)
                arad = num(vals.get('areaRadius') or 0)
                break
        img_scale = num(g.get('imageScale'), 1.0) or 1.0
        tur_scale = num(g.get('turretImageScale'), 1.0) or 1.0
        tsec = d.get('turret_1', {})
        toffx = num(tsec.get('x'), 0.0); toffy = num(tsec.get('y'), 0.0)
        tdrw = num(tsec.get('image_drawOffsetX'), 0.0); tdrwy = num(tsec.get('image_drawOffsetY'), 0.0)
        inc = 0.0; gr = c.get('generation_resources', '')
        if 'credits=' in gr: inc = num(gr.split('credits=')[1].split()[0])
        rows.append(dict(key=c.get('name', '?'), file=os.path.relpath(p, os.path.join(SRC, 'assets', 'units')),
                         override=c.get('overrideAndReplace', ''),
                         locale=c.get('displayLocaleKey') or c.get('name', '?'),
                         bodyPath=bp if bp and os.path.exists(bp) else '',
                         turPath=tp if tp and os.path.exists(tp) else '',
                         backPath=backp if backp and os.path.exists(backp) else '',
                         frames=int(num(g.get('total_frames'), 1) or 1),
                         price=int(num(c.get('price'))), buildSpeed=num(c.get('buildSpeed'), 1.0),
                         range=num(a.get('maxAttackRange')), damage=dmg, areaDamage=admg, areaRadius=arad,
                         shootDelay=frames(a.get('shootDelay')),
                         radius=num(c.get('radius'), 10), tech=int(num(c.get('techLevel'), 1) or 1),
                         maxhp=num(c.get('maxHp')), isBuilding=1 if str(c.get('isBuilding', '')).lower() == 'true' else 0,
                         moveSpeed=num(m.get('moveSpeed')), income=inc, moveType=m.get('movementType', 'NONE'),
                         imgScale=img_scale, turScale=tur_scale, turOffX=toffx, turOffY=toffy,
                         turDrawX=tdrw, turDrawY=tdrwy,
                         canAttackFlying=1 if str(a.get('canAttackFlyingUnits', '')).lower() == 'true' else 0,
                         canAttackLand=1 if str(a.get('canAttackLandUnits', '')).lower() == 'true' else 0,
                         builtFrom=[v for k, v in c.items() if k.startswith('builtFrom') and v and v.lower() not in ('none', 'nope', 'ignore')],
                         src='ini'))
    for (key, label, spr, tur, price, bs, rng, dmg, sd, rad, tech, hp, isb, mv, mtype, air) in JAVA:
        rows.append(dict(key=key, label=label, file='', locale=key, override='',
                         bodyPath=os.path.join(SRC, 'assets', 'drawable', spr),
                         turPath=os.path.join(SRC, 'assets', 'drawable', tur) if tur else '',
                         backPath='', backIdx=-1,
                         frames=JAVA_FRAMES.get(key, 1), price=price, buildSpeed=bs, range=rng, damage=dmg, areaDamage=0.0, areaRadius=0.0, shootDelay=sd,
                         radius=rad, tech=tech, maxhp=hp, isBuilding=isb, moveSpeed=mv, income=0.0,
                         moveType=mtype, canAttackFlying=air, canAttackLand=1, builtFrom=[], src='java',
                         imgScale=1.0, turScale=1.0, turOffX=0.0, turOffY=0.0, turDrawX=0.0, turDrawY=0.0))
    # labels from zh_cn
    zh = {}
    for line in open(os.path.join(SRC, 'assets', 'translations', 'Strings_zh_cn.properties'), encoding='utf-8'):
        mm = re.match(r'units\.([A-Za-z0-9_]+)\.name=(.*)', line.strip())
        if mm: zh[mm.group(1)] = mm.group(2)
    for r in rows:
        r['label'] = zh.get(r.get('locale', '')) or r.get('label') or r['key']
        if r['key'] == 'commandCenter': r['income'] = 18.0   # CommandCenter.getCreditIncomeRate() == 18.0f
    return rows

# frame counts from the Java constructors: T(fw)/a(tex,N) (SizedObject)
JAVA_FRAMES = {'commandCenter': 4, 'airFactory': 5, 'tankDestroyer': 3, 'heavyTank': 3, 'laserDefence': 2}
# back/overlay textures from the Java classes (BaseBuilding.overlayTexture)
JAVA_BACK = {'commandCenter': 'base_back.png', 'landFactory': 'land_factory_back.png',
             'experimentalLandFactory': 'experimental_unit_factory_base.png'}

def main():
    rows = collect()
    dedupe = {}
    order = []
    for r in rows:
        if r.get('src') == 'java' and r['key'] in JAVA_BACK:
            bp = os.path.join(SRC, 'assets', 'drawable', JAVA_BACK[r['key']])
            if os.path.exists(bp): r['backPath'] = bp
        for k in ('bodyPath', 'turPath', 'backPath'):
            pth = r.get(k, '')
            if pth and pth not in dedupe:
                dedupe[pth] = len(order); order.append(pth)
        r['sprIdx'] = dedupe.get(r.get('bodyPath', ''), -1)
        r['turIdx'] = dedupe.get(r.get('turPath', ''), -1)
        r['backIdx'] = dedupe.get(r.get('backPath', ''), -1)
    # terrain tile for the battlefield background (original shortgrass.png)
    grass = os.path.join(SRC, 'assets', 'tilesets', 'bitmaps', 'shortgrass.png')
    if os.path.exists(grass) and grass not in order:
        order.append(grass)
    # original sidebar background texture (GameUI.metalDarkTexture = R.drawable.metal_dark)
    md = os.path.join(SRC, 'assets', 'drawable', 'metal_dark.png')
    if os.path.exists(md) and md not in order:
        order.append(md)
    metal_idx = order.index(md) if md in order else -1
    # original sidebar action icons (unit_icon_*.png) for the modern editor sidebar
    icon_names = ['unit_icon_land','unit_icon_air','unit_icon_water','unit_icon_building',
                  'unit_icon_hover','unit_icon_underwater','unit_icon_builder',
                  'unit_icon_building_turrent','unit_icon_building_air_turrent','unit_icon_land_exp']
    icon_idx = {}
    for nm in icon_names:
        pp = os.path.join(SRC, 'assets', 'drawable', nm + '.png')
        if os.path.exists(pp):
            if pp not in order: order.append(pp)
            icon_idx[nm] = order.index(pp)
    r_all = dict(order=order)
    grass_idx = order.index(grass) if grass in order else -1
    json.dump(rows, open(os.path.join(ROOT, 'cache', 'units.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(order, open(os.path.join(ROOT, 'cache', 'sprite_order.json'), 'w'), ensure_ascii=False, indent=1)
    out = os.path.join(ROOT, 'src', 'units_gen.h')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('/* generated from the RWX repository (assets/units ini files, Java unit classes, Strings_zh_cn) */\n')
        f.write('#ifndef UNITS_GEN_H\n#define UNITS_GEN_H\n\n')
        f.write('typedef struct {\n')
        f.write('    const char *key; const char *label; const char *alias; int sprIdx; int turIdx; int backIdx;\n')
        f.write('    int frames; int price; float buildSpeed; float range; float damage; float shootDelay;\n')
        f.write('    float radius; int tech; float maxhp; int isBuilding; float moveSpeed; float income;\n')
        f.write('    float areaDamage; float areaRadius;\n')
        f.write('    int moveType; int canAttackFlying; int canAttackLand;\n')
        f.write('    float imgScale, turScale, turOffX, turOffY, turDrawX, turDrawY;\n')
        f.write('} UnitSpec;\n\n')
        f.write('enum { MT_NONE=0, MT_LAND, MT_AIR, MT_WATER, MT_HOVER, MT_OVERCLIFF, MT_OVERCLIFFWATER };\n\n')
        f.write('static const UnitSpec UNIT_SPECS[] = {\n')
        for r in rows:
            al = (r.get('override') or '').strip()
            if al.upper() == 'NONE': al = ''
            f.write('  {"%s", "%s", "%s", %d, %d, %d, %d, %d, %ff, %ff, %ff, %ff, %ff, %d, %ff, %d, %ff, %ff, %ff, %ff, %d, %d, %d, %ff, %ff, %ff, %ff, %ff, %ff},\n' % (
                r['key'], r['label'].replace('"', "'"), al, r['sprIdx'], r['turIdx'], r['backIdx'],
                r['frames'], r['price'], r['buildSpeed'], r['range'], r['damage'], r['shootDelay'], r['radius'],
                r['tech'], r['maxhp'], r['isBuilding'], r['moveSpeed'], r['income'],
                r['areaDamage'], r['areaRadius'], MT.get(r['moveType'], 0), r['canAttackFlying'], r['canAttackLand'],
                r['imgScale'], r['turScale'], r['turOffX'], r['turOffY'], r['turDrawX'], r['turDrawY']))
        f.write('};\n#define UNIT_SPEC_COUNT %d\n' % len(rows))
        f.write('#define GRASS_SPR_IDX %d\n' % grass_idx)
        f.write('#define METAL_DARK_SPR_IDX %d\n' % metal_idx)
        for nm,ix in icon_idx.items():
            f.write('#define ICON_%s %d\n' % (nm.upper(), ix))
        f.write('\n#endif\n')
    print('wrote', out, 'units', len(rows))

if __name__ == '__main__':
    main()
