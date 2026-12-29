# shellcheck shell=bash
# Small JSON files the scripts keep next to what they describe (an export's
# manifest, a background map's, saved extra data's): read one field, write one.
# Sourced by common.sh.

# json_get FILE KEY — one field ("" if it isn't there), of a file with a field a line
# (json_write's, Python's json.dump(indent=2)). In bash: run.sh's computers may have
# no Python.
json_get() {
    local value
    value=$(sed -nE "/^ *\"$2\": /{s/^ *\"$2\": (.*[^,]),?\$/\1/p;q}" "$1") || return
    if [[ "$value" == \"*\" ]]; then
        value="${value:1:-1}"
        # \", \\ and \u00e9 as the characters they stand for.
        value="${value//\\\"/\"}"
        LC_ALL=C.UTF-8 printf '%b\n' "$value"
    else
        echo "$value"
    fi
}

# json_write FILE key=value ... — write FILE with these fields: text values, or
# numbers with key:=123.
json_write() {
    python3 -c 'import json, sys
fields = {}
for arg in sys.argv[2:]:
    key, sep, value = arg.partition("=")
    if key.endswith(":"):
        fields[key[:-1]] = json.loads(value)
    else:
        fields[key] = value
json.dump(fields, open(sys.argv[1], "w"), indent=2)' "$@"
}
