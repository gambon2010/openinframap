"""
Fork: My layers between computers without a central server
(docs/plans/archive/peer-to-peer-layers.md): each has its own installation, and sends the others
the changes they don't have yet, by file or by the network.

- made.py: a change as it goes from computer to computer
- fold.py: what an item becomes from all the changes known of it (pure)
- log.py: the changes in the database, and the last one held from each computer
- links.py: the linked computers, and the layers shared with each
- sealed.py: the encrypted messages, the text two computers are linked by (pure)
- outgoing.py, incoming.py: making a message, taking one in
- to_check.py: the fields two computers changed without knowing of each other
- computers.py: the browser's requests; network.py: the exchanges by the network
"""
