# Signal propagation (spec 10.58, backlog)

Asked for (2026-11-20): a mode showing how far a radio reaches given the terrain and
the buildings. Not built yet; it builds on the terrain (`docs/plans/archive/terrain.md`:
the elevation tiles, the backend's reader, the line of sight).

What it needs, and what the steps above already lay down:

- **Terrain**: the backend's elevation reader (step 4), from the same file (6.6 m: finer than radio
  models are usually given). Mapterhorn is bare ground (a terrain model), so:
- **Buildings**: heights from the background map's buildings (Protomaps' `height`
  and `min_height`, already used by the 3D view), or IGN's BD TOPO buildings (a
  height for every building in France, Licence Ouverte) if those are too often
  missing; IGN's LiDAR HD surface model (ground plus buildings and trees) is another
  way, heavy.
- **Clutter**: forests and built-up land (the background map's land cover) as an
  added loss.
- **Models**: line of sight with Fresnel zone clearance (VHF/UHF radios), the
  Longley-Rice / ITM model (NTIA's public domain code; 20 MHz to 20 GHz, terrain
  aware) for range, ITU-R P.2108 for clutter. Inputs: frequency, power, antenna
  heights and gains, the receiver's sensitivity.
- **Computing**: in the backend, along radials from the transmitter (several
  hundred, one sample per terrain pixel, out to tens of km) with numpy; a coverage
  grid back to the map as an image or contours of received strength, in My layers'
  style so it can be kept. Fits the big picture's radio emulator.
- Decisions now that keep this open: lossless elevation tiles (Mapterhorn's are);
  one terrain file for drawing and for computing; the backend reader (step 4) as the
  only place elevations are read in Python.
