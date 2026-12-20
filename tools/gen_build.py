#!/usr/bin/env python3
"""Generate src/build_gen.h: what each producer can build (from the original Java)."""
import os, re, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC  = os.path.join(ROOT, "cache", "rwx_full")
J    = os.path.join(SRC, "core", "src", "main", "java", "com", "corrodinggames", "rts", "game", "units")

# builder (BuilderUnit.addAvailableActions): buildings placeable by the builder, with tech level gate
BUILDER = [
    ('extractor', 1), ('turret', 1), ('antiAirTurret', 1), ('landFactory', 1), ('airFactory', 1),
    ('seaFactory', 1), ('laserDefence', 1), ('repairbay', 1), ('fabricator', 1),
    ('experimentalLandFactory', 1), ('NukeLaucher', 14), ('AntiNukeLaucher', 15),
]
# factories: unit -> requires factory tech level 2?
FACTORIES = {
    'landFactory': [('builder', 1), ('tank', 1), ('hoverTank', 1), ('artillery', 1),
                    ('hovercraft', 2), ('heavyTank', 2), ('heavyHoverTank', 2), ('laserTank', 2)],
    'airFactory':  [('dropship', 2), ('gunShip', 2), ('amphibiousJet', 2)],
    'seaFactory':  [('builderShip', 1), ('gunBoat', 1), ('missileShip', 1), ('hovercraft', 1),
                    ('battleShip', 1), ('attackSubmarine', 1)],
    'commandCenter': [('builder', 1)],
    'mechFactory': [('mechGun', 1), ('mechMissile', 1), ('mechArtillery', 1), ('mechBunker', 1)],
}

def main():
    out = os.path.join(ROOT, 'src', 'build_gen.h')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('/* generated from the original Java (BuilderUnit / LandFactory / AirFactory / SeaFactory / CommandCenter) */\n')
        f.write('#ifndef BUILD_GEN_H\n#define BUILD_GEN_H\n\n')
        f.write('typedef struct { const char *key; const char *producer; int tech; } BuildEntry;\n')
        f.write('static const BuildEntry BUILD_ENTRIES[] = {\n')
        for k, t in BUILDER:
            f.write('  {"%s", "builder", %d},\n' % (k, t))
        for prod, lst in FACTORIES.items():
            for k, t in lst:
                f.write('  {"%s", "%s", %d},\n' % (k, prod, t))
        f.write('};\n#define BUILD_ENTRY_COUNT %d\n\n#endif\n' % (len(BUILDER) + sum(len(v) for v in FACTORIES.values())))
    print('wrote', out)

if __name__ == '__main__':
    main()
