"""Cuts the few seconds Hedgerow uses out of the free sound packs listed in ../CREDITS.fx.md, into rec/*.flac.

  python cut_takes.py <folder with the unpacked downloads>     (only needed to change a cut; rec/ is in the repo)
"""
import os, sys, glob, subprocess
import numpy as np

SR, REC = 44100, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rec')
# name: (file, [start seconds, ...], length). Guns start a hair before the crack.
G, K, M, R = 'Prepared SFX Library/', 'impact-sounds/', 'metal/', 'rel/'
CUTS = {
    'rifle_near': (G + 'SKS/U_14P.wav', [3.58, 6.75, 10.21], 0.9), 'rifle_mid': (G + 'SKS/U_19P.wav', [2.61, 8.02, 12.78], 1.6),
    'smg_near': (G + 'PPSh/P_30P.wav', [0.97, 4.39, 8.24], 0.7), 'smg_mid': (G + 'Carl Gustav M45/G_20P.wav', [0.35, 5.27], 1.2),
    'lmg_near': (G + 'AK-47/C_28P.wav', [0.61, 3.26, 6.02], 0.8), 'lmg_mid': (G + 'AK-47/C_31P.wav', [0.34, 4.42], 1.4),
    'shotgun_near': (G + 'Model 12/K_22P.wav', [0.84, 7.45], 1.0), 'shotgun_mid': (G + 'Model 12/K_17P.wav', [0.91, 7.06], 1.8),
    'sniper_near': (G + 'Mosin Nagant/M_21P.wav', [1.03, 5.02, 9.16], 1.0), 'sniper_mid': (G + 'Mosin Nagant/M_26P.wav', [1.14, 6.10, 10.74], 2.0),
    'pistol_near': (G + '1911/A_42P.wav', [0.94, 5.00], 0.8), 'pistol_mid': (G + '1911/A_34P.wav', [1.54, 6.65], 1.2),
    'thump': (G + 'Tikka/W_29P.wav', [0.58, 5.66], 0.6), 'far_big': (G + '1917/B_16P.wav', [0.61, 5.97], 2.4), 'far_small': (G + 'Carl Gustav M45/G_20P.wav', [2.26, 5.27], 1.5),
    'boom': (R + 'chunky.mp3', [0.0], 3.4), 'bang': ('bang/bang_0[69].ogg', [0.0], 1.1),
    'mag_out': (R + 'gun_reload_-_starninjas/gun_reload.1.ogg', [0.19], 0.27), 'mag_in': (R + 'gun_reload_-_starninjas/gun_reload.2.ogg', [0.99], 0.24),
    'bolt': (R + 'assaultriflereload1_0.wav', [1.03], 0.42), 'bolt_open': (R + 'reload.wav', [0.56], 0.24), 'bolt_close': (R + 'reload.wav', [1.02], 0.32),
    'pump': (R + 'shotgunsounds/ShotgunSounds/Rack.mp3', [0.62], 0.44), 'shell': (R + 'shotgunsounds/ShotgunSounds/Subsequent_Shells.mp3', [0.67], 0.62), 'shell2': (R + 'shotgunsounds/ShotgunSounds/First_Shell.mp3', [0.35], 0.52),
    'clip': (R + 'clipload1.wav', [0.02], 0.2), 'lid': (M + 'metal_open_01.ogg', [0.05], 0.3), 'belt': (M + 'keys_02.ogg', [0.0], 0.42), 'dry': (R + 'clipload2.wav', [0.05], 0.14), 'pin': (M + 'lock_open_01.ogg', [0.28], 0.4),
    'step_stone': (K + 'footstep_concrete_00*.mp3', [0.0], 0.42), 'step_wood': (K + 'footstep_wood_00*.mp3', [0.0], 0.42), 'step_grass': (K + 'footstep_grass_00*.mp3', [0.0], 0.42), 'step_dirt': (K + 'footstep_snow_00*.mp3', [0.0], 0.42), 'step_water': ('sfx2/sfx100v2_footstep_wet_0*.ogg', [0.0], 0.42),
    'stone': (K + 'impactMining_00*.mp3', [0.0], 0.4), 'plaster': (K + 'impactGeneric_light_00*.mp3', [0.0], 0.4), 'plank': (K + 'impactPlank_medium_00*.mp3', [0.0], 0.45), 'metal': (K + 'impactMetal_medium_00*.mp3', [0.0], 0.5), 'metal_light': (K + 'impactMetal_light_00*.mp3', [0.0], 0.4), 'soft': (K + 'impactSoft_medium_00*.mp3', [0.0], 0.35), 'punch': (K + 'impactPunch_heavy_00*.mp3', [0.0], 0.4),
    'swish': ('amb/swishes/swishes/swish-[3579].wav', [0.0], 0.2), 'splash': ('water/splash_0[2357].ogg', [0.0], 0.75), 'slime': ('water/slime_*[0149][4569].ogg', [0.0], 0.6),
    'growl': ('zomb/**/zombie-[1-9].wav', [0.0], 1.0), 'groan': ('zomb/**/zombie-1[5678].wav', [0.0], 1.6), 'coins': ('rpg-audio/handleCoins*.mp3', [0.0], 0.6),
    'forest': ('amb/Forest_Ambience_0.mp3', [0.5], 43.5), 'birds': ('amb/birds-isaiah658_0.ogg', [0.0], 30.6), 'crickets': ('amb/crickets-oneloop.mp3', [0.2], 22.5), 'wind': ('amb/wind/wind/Wind*.ogg', [0.0], 6.6),
}


def load(p, ch):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).reshape(-1, ch)


if __name__ == '__main__':
    src = sys.argv[1]; os.makedirs(REC, exist_ok=True)
    for name, (pat, starts, d) in CUTS.items():
        files = sorted(f for f in glob.glob(os.path.join(glob.escape(src), '**', pat), recursive=True) if '/._' not in f and '__MACOSX' not in f)
        files = list({os.path.basename(f): f for f in files}.values())
        assert files, (name, pat)
        ch, n = (2 if name in ('forest', 'birds') else 1), 0
        for f in files:
            x = load(f, ch)
            for t in starts:
                y = x[max(0, int((t - 0.012 if '_near' in name or '_mid' in name else t) * SR)):][:int(d * SR)]
                y = y / max(1.0, np.abs(y).max() / 0.98) if name not in ('forest', 'birds', 'crickets') else y / np.abs(y).max() * 0.5
                codec = ['-c:a', 'libvorbis', '-q:a', '5', os.path.join(REC, f'{name}_{n}.ogg')] if d > 5 else ['-c:a', 'flac', '-sample_fmt', 's16', os.path.join(REC, f'{name}_{n}.flac')]
                subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', *codec], input=y.astype(np.float32).tobytes(), check=True); n += 1
        print(name, n)
