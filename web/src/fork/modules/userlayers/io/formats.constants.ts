// Fork: import and export formats (formats.ts): its constants and tables.

// What says what an item is in My layers (kept on export, read back on import).
export const OWN = [
  'kind',
  'sidc',
  'modifiers',
  'axis',
  'axisWidth',
  'size',
  'color',
  'width',
  'image',
  'copy',
  'measure',
  'radii',
  // A line of sight's heights; a radio.
  'observer',
  'target',
  'trees',
  'buildings',
  'radio',
  // A copied building.
  'building_id',
  'height',
  'floors',
  'locked',
  'status',
  'about',
  'valid_from',
  'valid_to'
]

/** Those that are words; the others are written in KML as JSON. */
export const TEXTS = new Set(['kind', 'sidc', 'color', 'image', 'measure', 'valid_from', 'valid_to'])

// The property togeojson puts a KML's TimeSpan in.
export const KML_PERIOD = 'timespan'

// ---------------------------------------------------------------------------------
// Export

export const NAME_KEYS = ['name', 'Name', 'NAME', 'title', 'Title', 'label']

export const NOTE_KEYS = ['description', 'desc', 'notes', 'Description', 'cmt']

// What KML and GPX readers add about the look: not worth keeping as notes.
export const STYLE_KEYS =
  /^(stroke|fill|marker|icon|label|styleUrl|styleHash|styleMapHash|visibility|_gpxType|times|coordinateProperties)/
