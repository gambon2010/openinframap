"""Fork: what an AI program's tool can't do, said so that the model can ask again."""


class Refused(Exception):
    """Its words are the tool's answer."""
