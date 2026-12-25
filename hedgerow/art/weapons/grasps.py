"""Where each palm goes (gun space; left hands in real coordinates). fingers = direction of the back of the hand, palm = way the palm faces.
anchor = the point of the hand (resting hand frame) that lands on `at`; default is the middle of the palm."""
def pinch(at, fingers, palm, groups, w=0.013, **k):
    """Held between the pads of thumb and forefinger, w apart, centred on `at`."""
    return dict(at=at, fingers=fingers, palm=palm, groups=groups, pinch=w, push=False, start={3: [0.7, 0.7, 0.4], 4: [0.8, 0.9, 0.5], 5: [0.9, 1.0, 0.6]}, cap={3: [0.75, 0.75, 0.45], 4: [0.9, 1.0, 0.6], 5: [1.0, 1.1, 0.7]}, **k)


rifle = lambda at, trig: dict(at=[at[0], at[1] - 0.006, at[2] - 0.026], fingers=[-0.15, -0.1, -0.98], palm=[-1, -0.02, 0.13], trigger=trig, thumb=[-0.12, 0.32, 0.05], start={3: [0.35, 0.5, 0.3], 4: [0.35, 0.5, 0.3], 5: [0.35, 0.5, 0.3]}, cap={5: [1.0, 1.1, 0.7]})
pistol = lambda at, trig, **k: dict(at=at, fingers=[-0.32, 0.08, -0.94], palm=[-0.92, 0.06, -0.36], trigger=trig, thumb=[0.0, 0.15, 0.75], start={3: [0.45, 0.6, 0.35], 4: [0.4, 0.5, 0.3], 5: [0.4, 0.5, 0.3]}, **k)
under = lambda at: dict(at=at, fingers=[0.72, 0.12, -0.68], palm=[0.12, 1, 0.02])
GRASPS = {
    'hand': {'Lopen': dict(angles=[[0.0, 0.0, 0.0], [0.05, 0.1, 0.1], [0.08, 0.15, 0.1], [0.12, 0.2, 0.15], [0.15, 0.25, 0.2]]), 'Ropen': dict(angles=[[0.0, 0.0, 0.0], [0.05, 0.1, 0.1], [0.08, 0.15, 0.1], [0.12, 0.2, 0.15], [0.15, 0.25, 0.2]]),
             'Lball': dict(angles=[[0.25, 0.3, 0.3], [0.45, 0.6, 0.35], [0.5, 0.65, 0.35], [0.55, 0.65, 0.4], [0.55, 0.7, 0.4]])},
    'warden': {
        'R': rifle([0.016, -0.01, 0.082], [0.0045, -0.024, -0.0385]), 'L': under([-0.004, 0.0, -0.352]),
        'Lmag': dict(at=[-0.004, -0.056, -0.131], fingers=[0.86, 0.1, -0.5], palm=[0.1, 1, 0.0], groups=['mag']),
        'Rbolt': pinch([0.056, 0.079, -0.07], [-0.62, -0.18, -0.76], [-0.3, -0.92, 0.1], ['bolt']),
    },
    'wasp': {
        'R': pistol([0.014, -0.052, 0.05], [0.0045, -0.0085, -0.0305]),
        'L': dict(at=[-0.018, -0.052, -0.198], fingers=[0.42, 0.16, -0.9], palm=[0.9, 0, 0.42], thumb=[0.0, 0.0, 0.5]),
        'Lmag': dict(at=[-0.012, -0.135, -0.2], fingers=[0.38, 0.12, -0.92], palm=[0.92, 0, 0.38], groups=['mag']),
        'Lbolt': pinch([-0.045, 0.054, -0.108], [0.75, 0.15, -0.64], [0.1, -0.95, 0.1], ['bolt']),
    },
    'anvil': {
        'R': pistol([0.0155, -0.057, 0.055], [0.0045, -0.0145, -0.0225]), 'L': under([-0.004, -0.0155, -0.335]),
        'Lmag': dict(at=[-0.012, -0.146, -0.138], fingers=[0.62, 0.2, -0.75], palm=[0.15, 1, 0.1], groups=['mag']),
        'Lbolt': pinch([-0.062, 0.06, -0.064], [0.75, 0.15, -0.64], [0.1, -0.95, 0.1], ['bolt']),
    },
    'knocker': {
        'R': rifle([0.0155, -0.006, 0.152], [0.0045, -0.027, 0.0295]), 'L': dict(under([-0.003, -0.007, -0.33]), groups=['pump']),
        'Lshell': pinch([-0.003, -0.034, -0.04], [0.6, 0.25, -0.76], [0.45, 0.85, 0.3], ['shell'], w=0.02),
    },
    'heron': {
        'R': rifle([0.0155, -0.012, 0.09], [0.0045, -0.0255, -0.0275]), 'L': under([-0.004, 0.0, -0.365]),
        'Lmag': dict(at=[-0.004, -0.04, -0.11], fingers=[0.86, 0.1, -0.5], palm=[0.1, 1, 0.0], groups=['mag']),
        'Rbolt': pinch([0.045, 0.0165, 0.066], [-0.55, -0.12, -0.82], [-0.3, -0.92, 0.1], ['bolt']),
    },
    'pip': {
        'R': pistol([0.0135, -0.046, 0.036], [0.0045, -0.0045, -0.0395]),
        'L': dict(at=[-0.03, -0.056, 0.012], fingers=[0.42, -0.22, -0.88], palm=[0.9, 0.05, 0.42], thumb=[0.0, 0.0, 0.55], start={3: [0.3, 0.4, 0.3], 4: [0.3, 0.4, 0.3], 5: [0.3, 0.4, 0.3]}, plus='R'),
        'Lmag': dict(at=[-0.002, -0.1, 0.036], fingers=[0.7, 0.15, -0.7], palm=[0.1, 1, 0.05], groups=['mag']),
        'Lslide': dict(at=[-0.004, 0.068, 0.018], fingers=[0.9, 0.0, -0.42], palm=[0.05, -1, 0.0], groups=['slide']),
    },
}
