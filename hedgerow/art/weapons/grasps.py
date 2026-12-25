"""Where each palm goes (gun space; left hands in real coordinates). fingers = direction of the back of the hand, palm = way the palm faces."""
GRASPS = {
    'warden': {
        'R': dict(at=[0.016, -0.01, 0.082], fingers=[-0.14, -0.46, -0.87], cap={5: [1.0, 1.1, 0.7]}, palm=[-1, -0.02, 0.1], trigger=[0.0045, -0.024, -0.0385], thumb=[-0.12, 0.32, 0.05]),
        'L': dict(at=[-0.004, 0.0, -0.352], fingers=[0.72, 0.12, -0.68], palm=[0.12, 1, 0.02], thumb=[0.0, 0.0, 0.0]),
        'Lmag': dict(at=[-0.004, -0.056, -0.131], fingers=[0.86, 0.1, -0.5], palm=[0.1, 1, 0.0], groups=['mag']),
        'Rbolt': dict(at=[0.05, 0.078, -0.07], fingers=[-0.5, 0.05, -0.86], palm=[-0.3, -1, 0], groups=['bolt']),
    },
}
