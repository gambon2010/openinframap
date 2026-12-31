"""Fork: satellite imagery. Metropolitan France's départements, for IGN's BD ORTHO
(downloaded one département at a time, bdortho/): code, name, area (km²), bounds
(west, south, east, north) and the Geofabrik region it's in. Made once from
france-geojson's simplified outlines (github.com/gregoiredavid/france-geojson) and
Geofabrik's index; départements don't move."""

from __future__ import annotations

DEPARTEMENTS: dict[str, tuple[str, int, tuple[float, float, float, float], str]] = {
    "01": ("Ain", 5739, (4.729, 45.613, 6.17, 46.514), "rhone-alpes"),
    "02": ("Aisne", 7369, (2.959, 48.839, 4.256, 50.069), "picardie"),
    "03": ("Allier", 7327, (2.281, 45.931, 3.998, 46.804), "auvergne"),
    "04": (
        "Alpes-de-Haute-Provence",
        6953,
        (5.499, 43.668, 6.962, 44.659),
        "provence-alpes-cote-d-azur",
    ),
    "05": (
        "Hautes-Alpes",
        5645,
        (5.419, 44.186, 7.077, 45.127),
        "provence-alpes-cote-d-azur",
    ),
    "06": (
        "Alpes-Maritimes",
        4258,
        (6.636, 43.48, 7.716, 44.361),
        "provence-alpes-cote-d-azur",
    ),
    "07": ("Ardèche", 5523, (3.863, 44.265, 4.886, 45.366), "rhone-alpes"),
    "08": ("Ardennes", 5200, (4.031, 49.232, 5.394, 50.161), "champagne-ardenne"),
    "09": ("Ariège", 4882, (0.826, 42.572, 2.176, 43.316), "midi-pyrenees"),
    "10": ("Aube", 5983, (3.388, 47.924, 4.862, 48.712), "champagne-ardenne"),
    "11": ("Aude", 6311, (1.688, 42.653, 3.241, 43.454), "languedoc-roussillon"),
    "12": ("Aveyron", 8723, (1.84, 43.692, 3.45, 44.937), "midi-pyrenees"),
    "13": (
        "Bouches-du-Rhône",
        5065,
        (4.23, 43.163, 5.803, 43.924),
        "provence-alpes-cote-d-azur",
    ),
    "14": ("Calvados", 5547, (-1.155, 48.752, 0.446, 49.43), "basse-normandie"),
    "15": ("Cantal", 5735, (2.063, 44.616, 3.361, 45.478), "auvergne"),
    "16": ("Charente", 5934, (-0.46, 45.192, 0.943, 46.139), "poitou-charentes"),
    "17": (
        "Charente-Maritime",
        6865,
        (-1.561, 45.089, 0.006, 46.366),
        "poitou-charentes",
    ),
    "18": ("Cher", 7242, (1.778, 46.42, 3.079, 47.629), "centre"),
    "19": ("Corrèze", 5852, (1.227, 44.924, 2.527, 45.755), "limousin"),
    "21": ("Côte-d'Or", 8730, (4.066, 46.901, 5.519, 48.031), "bourgogne"),
    "22": ("Côtes-d'Armor", 6930, (-3.659, 48.034, -1.911, 48.868), "bretagne"),
    "23": ("Creuse", 5563, (1.375, 45.664, 2.611, 46.455), "limousin"),
    "24": ("Dordogne", 9159, (-0.04, 44.577, 1.448, 45.715), "aquitaine"),
    "25": ("Doubs", 5218, (5.699, 46.554, 7.062, 47.563), "franche-comte"),
    "26": ("Drôme", 6522, (4.649, 44.116, 5.827, 45.344), "rhone-alpes"),
    "27": ("Eure", 5998, (0.297, 48.667, 1.803, 49.484), "haute-normandie"),
    "28": ("Eure-et-Loir", 5888, (0.769, 47.954, 1.994, 48.941), "centre"),
    "29": ("Finistère", 6740, (-5.104, 47.763, -3.387, 48.726), "bretagne"),
    "2A": ("Corse-du-Sud", 3976, (8.552, 41.367, 9.408, 42.381), "corse"),
    "2B": ("Haute-Corse", 4679, (8.573, 41.832, 9.56, 43.007), "corse"),
    "30": ("Gard", 5842, (3.264, 43.46, 4.842, 44.46), "languedoc-roussillon"),
    "31": ("Haute-Garonne", 6305, (0.442, 42.69, 2.048, 43.921), "midi-pyrenees"),
    "32": ("Gers", 6258, (-0.282, 43.311, 1.201, 44.075), "midi-pyrenees"),
    "33": ("Gironde", 10035, (-1.262, 44.194, 0.315, 45.562), "aquitaine"),
    "34": ("Hérault", 6193, (2.547, 43.213, 4.194, 43.972), "languedoc-roussillon"),
    "35": ("Ille-et-Vilaine", 6796, (-2.287, 47.631, -1.018, 48.699), "bretagne"),
    "36": ("Indre", 6869, (0.867, 46.347, 2.204, 47.277), "centre"),
    "37": ("Indre-et-Loire", 6119, (0.053, 46.737, 1.365, 47.709), "centre"),
    "38": ("Isère", 7828, (4.745, 44.696, 6.359, 45.884), "rhone-alpes"),
    "39": ("Jura", 5008, (5.255, 46.261, 6.207, 47.304), "franche-comte"),
    "40": ("Landes", 9310, (-1.525, 43.492, 0.137, 44.532), "aquitaine"),
    "41": ("Loir-et-Cher", 6380, (0.581, 47.186, 2.248, 48.133), "centre"),
    "42": ("Loire", 4768, (3.691, 45.235, 4.759, 46.276), "rhone-alpes"),
    "43": ("Haute-Loire", 4969, (3.1, 44.744, 4.49, 45.428), "auvergne"),
    "44": (
        "Loire-Atlantique",
        6966,
        (-2.559, 46.86, -0.95, 47.835),
        "pays-de-la-loire",
    ),
    "45": ("Loiret", 6761, (1.513, 47.483, 3.128, 48.345), "centre"),
    "46": ("Lot", 5198, (0.982, 44.204, 2.207, 45.046), "midi-pyrenees"),
    "47": ("Lot-et-Garonne", 5326, (-0.141, 43.976, 1.075, 44.762), "aquitaine"),
    "48": ("Lozère", 5149, (2.982, 44.114, 3.998, 44.971), "languedoc-roussillon"),
    "49": ("Maine-et-Loire", 7114, (-1.344, 46.976, 0.235, 47.81), "pays-de-la-loire"),
    "50": ("Manche", 5994, (-1.947, 48.457, -0.735, 49.726), "basse-normandie"),
    "51": ("Marne", 8137, (3.396, 48.516, 5.038, 49.408), "champagne-ardenne"),
    "52": ("Haute-Marne", 6215, (4.636, 47.577, 5.891, 48.689), "champagne-ardenne"),
    "53": ("Mayenne", 5174, (-1.238, 47.733, -0.052, 48.563), "pays-de-la-loire"),
    "54": ("Meurthe-et-Moselle", 5233, (5.464, 48.351, 7.123, 49.563), "lorraine"),
    "55": ("Meuse", 6186, (4.889, 48.418, 5.854, 49.617), "lorraine"),
    "56": ("Morbihan", 6814, (-3.734, 47.283, -2.036, 48.203), "bretagne"),
    "57": ("Moselle", 6199, (5.893, 48.527, 7.64, 49.51), "lorraine"),
    "58": ("Nièvre", 6822, (2.849, 46.652, 4.231, 47.588), "bourgogne"),
    "59": ("Nord", 5711, (2.068, 49.969, 4.228, 51.088), "nord-pas-de-calais"),
    "60": ("Oise", 5857, (1.69, 49.061, 3.163, 49.758), "picardie"),
    "61": ("Orne", 6107, (-0.86, 48.182, 0.967, 48.973), "basse-normandie"),
    "62": ("Pas-de-Calais", 6649, (1.556, 50.036, 3.188, 51.007), "nord-pas-de-calais"),
    "63": ("Puy-de-Dôme", 7964, (2.388, 45.287, 3.984, 46.254), "auvergne"),
    "64": ("Pyrénées-Atlantiques", 7641, (-1.789, 42.778, 0.03, 43.596), "aquitaine"),
    "65": ("Hautes-Pyrénées", 4481, (-0.327, 42.675, 0.646, 43.606), "midi-pyrenees"),
    "66": (
        "Pyrénées-Orientales",
        4114,
        (1.726, 42.334, 3.174, 42.918),
        "languedoc-roussillon",
    ),
    "67": ("Bas-Rhin", 4761, (6.956, 48.12, 8.233, 49.074), "alsace"),
    "68": ("Haut-Rhin", 3509, (6.846, 47.422, 7.622, 48.31), "alsace"),
    "69": ("Rhône", 3238, (4.249, 45.454, 5.159, 46.303), "rhone-alpes"),
    "70": ("Haute-Saône", 5349, (5.373, 47.254, 6.824, 48.024), "franche-comte"),
    "71": ("Saône-et-Loire", 8552, (3.629, 46.157, 5.463, 47.155), "bourgogne"),
    "72": ("Sarthe", 6189, (-0.448, 47.569, 0.914, 48.481), "pays-de-la-loire"),
    "73": ("Savoie", 6230, (5.623, 45.052, 7.184, 45.938), "rhone-alpes"),
    "74": ("Haute-Savoie", 4576, (5.807, 45.684, 7.044, 46.408), "rhone-alpes"),
    "75": ("Paris", 103, (2.224, 48.816, 2.463, 48.902), "ile-de-france"),
    "76": ("Seine-Maritime", 6261, (0.07, 49.252, 1.79, 50.071), "haute-normandie"),
    "77": ("Seine-et-Marne", 5885, (2.403, 48.122, 3.556, 49.118), "ile-de-france"),
    "78": ("Yvelines", 2290, (1.447, 48.44, 2.227, 49.085), "ile-de-france"),
    "79": ("Deux-Sèvres", 6013, (-0.892, 45.97, 0.22, 47.108), "poitou-charentes"),
    "80": ("Somme", 6131, (1.382, 49.572, 3.177, 50.362), "picardie"),
    "81": ("Tarn", 5741, (1.539, 43.384, 2.935, 44.2), "midi-pyrenees"),
    "82": ("Tarn-et-Garonne", 3712, (0.738, 43.771, 1.99, 44.393), "midi-pyrenees"),
    "83": ("Var", 5985, (5.656, 42.983, 6.934, 43.806), "provence-alpes-cote-d-azur"),
    "84": (
        "Vaucluse",
        3551,
        (4.649, 43.659, 5.757, 44.423),
        "provence-alpes-cote-d-azur",
    ),
    "85": ("Vendée", 6709, (-2.399, 46.267, -0.538, 47.085), "pays-de-la-loire"),
    "86": ("Vienne", 6976, (-0.102, 46.049, 1.211, 47.176), "poitou-charentes"),
    "87": ("Haute-Vienne", 5521, (0.63, 45.444, 1.904, 46.4), "limousin"),
    "88": ("Vosges", 5846, (5.409, 47.813, 7.198, 48.514), "lorraine"),
    "89": ("Yonne", 7405, (2.849, 47.313, 4.34, 48.4), "bourgogne"),
    "90": (
        "Territoire de Belfort",
        604,
        (6.757, 47.433, 7.136, 47.823),
        "franche-comte",
    ),
    "91": ("Essonne", 1799, (1.915, 48.286, 2.585, 48.776), "ile-de-france"),
    "92": ("Hauts-de-Seine", 174, (2.146, 48.73, 2.336, 48.951), "ile-de-france"),
    "93": ("Seine-Saint-Denis", 233, (2.291, 48.807, 2.593, 49.01), "ile-de-france"),
    "94": ("Val-de-Marne", 246, (2.309, 48.688, 2.607, 48.861), "ile-de-france"),
    "95": ("Val-d'Oise", 1244, (1.609, 48.909, 2.591, 49.232), "ile-de-france"),
}


def area_name(code: str) -> str:
    """A département's file name: fr-67 (<area>.sat-detailed-fr_ign.pmtiles)."""
    return f"fr-{code.lower()}"


def unit_name(code: str) -> str:
    return DEPARTEMENTS[code][0]


def unit_code(typed: str) -> str:
    """A département's code as typed ("2a", "1"): "2A", "01"."""
    return typed.upper() if typed[-1:].isalpha() else typed.zfill(2)
