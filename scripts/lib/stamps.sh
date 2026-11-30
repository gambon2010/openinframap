# shellcheck shell=bash
# A build step's result reused when what it's made from is the same (scripts/stamps.py
# for the Python steps): a stamp of its inputs written beside the result once it's
# whole, compared the next time.
# Sourced by common.sh.

# stamp_of DATA... -- CODE... — the inputs' identity: each data file's size and date
# (gigabytes: not read), each code file's contents. A data file missing is said so.
stamp_of() {
    local code=0 path
    for path in "$@"; do
        if [[ "$path" == -- ]]; then
            code=1
        elif [[ "$code" == 1 ]]; then
            echo "$(basename "$path") $(md5sum < "$path" | cut -d' ' -f1)"
        elif [[ -f "$path" ]]; then
            echo "$(basename "$path") $(stat -c '%s %Y' "$path")"
        else
            echo "$(basename "$path") missing"
        fi
    done
}

# is_current STAMP_FILE STAMP — whether the result beside STAMP_FILE was made from
# these inputs (no stamp: never made, or only in part, as it's written last).
is_current() {
    [[ -f "$1" && "$(cat "$1")" == "$2" ]]
}

# write_stamp STAMP_FILE STAMP — once the result is whole.
write_stamp() {
    printf '%s\n' "$2" > "$1"
}
