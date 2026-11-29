-- Tower numbers are worked out again each build, numbered from 1 along each line
-- (tower_numbers/, the owner's choice): the register that kept the numbers people
-- saw goes (1.6 million rows, 183 MB).
DROP TABLE IF EXISTS userdata.tower_ref;
DROP TABLE IF EXISTS userdata.tower_line_ref;
