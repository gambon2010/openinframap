"""How My layers' catalogue (make_symbol_catalog.py) differs from the standard's tables:
graphics left out, and names that say what a graphic is without the heading above it."""

# (code, name, geometry: "L", "A", "M", or none for a point symbol)
CatalogueEntry = tuple[str, str, str | None]

# The standard names two graphics "Engagement area": this one is the double.
LEFT_OUT = {"G*G*DAE--------"}

# The fire support areas come twice, by how they're drawn. The rectangular ones need a
# width, which the drawing tool never asks for; the irregular ones draw a rectangle too.
RECTANGULAR = ", rectangular"
IRREGULAR = ", irregular"

# In the tables as rectangular only: offered drawn point by point, under a code of ours.
PAA_RECTANGULAR = "G*F*ACPR-------"
PAA: CatalogueEntry = ("G*F*ACPI-------", "Position area for artillery (PAA)", "A")

RENAMED = {
    # Two versions of one graphic (graphics/variants.ts): the same name, then which.
    "G*T*B----------": "Block (task)",
    "G*M*OEB--------": "Block (obstacle)",
    "G*T*T----------": "Disrupt (task)",
    "G*M*OED--------": "Disrupt (obstacle)",
    "G*T*F----------": "Fix (task)",
    "G*M*OEF--------": "Fix (obstacle)",
    "G*G*OLAGM------": "Main attack (axis of advance)",
    "G*G*OLKGM------": "Main attack (direction of attack)",
    "G*G*OLAGS------": "Supporting attack (axis of advance)",
    "G*G*OLKGS------": "Supporting attack (direction of attack)",
    "G*G*OLAV-------": "Aviation attack (axis of advance)",
    "G*G*OLKA-------": "Aviation attack (direction of attack)",
    # Manoeuvre.
    "G*G*OLAA-------": "Airborne attack (axis of advance)",
    "G*G*OLAR-------": "Rotary wing attack (axis of advance)",
    "G*G*GLB--------": "Boundary",
    "G*G*AAF--------": "Short-range air defense engagement zone (SHORADEZ)",
    "G*G*AAML-------": "Low altitude missile engagement zone (LOMEZ)",
    "G*G*AAMH-------": "High altitude missile engagement zone (HIMEZ)",
    "G*G*DABP-------": "Battle position, prepared but not occupied",
    # Obstacles.
    "G*M*OET--------": "Turn (obstacle)",
    "G*M*OGB--------": "Obstacle belt",
    "G*M*OGL--------": "Obstacle line",
    "G*M*OGZ--------": "Obstacle zone",
    "G*M*OADU-------": "Antitank ditch, under construction",
    "G*M*OADC-------": "Antitank ditch, complete",
    "G*M*OFD--------": "Minefield (dynamic)",
    "G*M*OFG--------": "Minefield gap",
    "G*M*ORP--------": "Roadblock, planned",
    "G*M*ORS--------": "Roadblock, explosives safe (readiness 1)",
    "G*M*ORA--------": "Roadblock, explosives armed but passable (readiness 2)",
    "G*M*ORC--------": "Roadblock, complete (executed)",
    "G*M*OWU--------": "Wire obstacle, unspecified",
    "G*M*BDE--------": "Obstacle bypass, easy",
    "G*M*BDD--------": "Obstacle bypass, difficult",
    "G*M*BDI--------": "Obstacle bypass, impossible",
    "G*M*BCE--------": "Ford, easy",
    "G*M*BCD--------": "Ford, difficult",
    "G*M*BCL--------": "Crossing lane",
    # Fire support.
    "G*F*ATS--------": "Smoke target",
    "G*F*ACSI-------": "Fire support area (FSA)",
    "G*F*ACAI-------": "Airspace coordination area (ACA)",
    "G*F*ACFI-------": "Free fire area (FFA)",
    "G*F*ACNI-------": "No fire area (NFA)",
    "G*F*ACRI-------": "Restrictive fire area (RFA)",
    "G*F*ACDI-------": "Dead space area (DA)",
    "G*F*ACZI-------": "Zone of responsibility (ZOR)",
    "G*F*ACBI-------": "Target build up area (TBA)",
    "G*F*ACVI-------": "Target value area (TVAR)",
    "G*F*AZXI-------": "Call for fire zone (CFFZ)",
    "G*F*AZFI-------": "Critical friendly zone (CFZ)",
    # Support.
    "G*S*LRO--------": "Main supply route, one-way traffic",
    "G*S*LRW--------": "Main supply route, two-way traffic",
    "G*S*LRT--------": "Supply route, alternating traffic",
    "G*S*ASB--------": "Brigade support area (BSA)",
    "G*S*ASD--------": "Division support area (DSA)",
    "G*S*ASR--------": "Regimental support area (RSA)",
    # Other.
    "G*O*HN---------": "Navigational hazard",
    "G*O*BE---------": "Bearing line, electronic",
    "G*O*BA---------": "Bearing line, acoustic",
    "G*O*BT---------": "Bearing line, torpedo",
    "G*O*BO---------": "Bearing line, electro-optical intercept",
}


def as_offered(code: str, name: str, geometry: str | None) -> CatalogueEntry | None:
    """A graphic of the standard's tables as the catalogue has it (none: left out)."""
    if code == PAA_RECTANGULAR:
        return PAA
    if code in LEFT_OUT or name.endswith(RECTANGULAR):
        return None
    return code, RENAMED.get(code, name.removesuffix(IRREGULAR)), geometry
