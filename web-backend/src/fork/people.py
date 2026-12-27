"""Fork: the people of the registers: those running companies (INPI's), the elected
officials (the Interior's): how they're written, their numbers."""

from typing import Optional

# A person's number: 64 bits, signed (extra.person_number).
LARGEST_NUMBER = 2**63 - 1


def person_name(last_name: str, used_name: Optional[str], first_names: Optional[str]) -> str:
    """A person as written: "Jean MARTIN", the first first name (the one used), the last
    name as registered;
    a used name (a married name...) first, the registered one after: "Marie DUPONT
    (DURAND)"."""
    renamed = used_name and used_name.lower() != last_name.lower()
    last = f"{used_name} ({last_name})" if renamed else last_name
    if not first_names:
        return last
    first = first_names.split()[0].title()
    return f"{first} {last}"


def person_number(asked: str) -> Optional[int]:
    """A person's number from the address, None if it can't be one."""
    try:
        number = int(asked)
    except ValueError:
        return None
    return number if -LARGEST_NUMBER - 1 <= number <= LARGEST_NUMBER else None
