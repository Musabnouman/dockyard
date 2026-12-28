# Security

Dockyard decides who may change what. A hole in it is serious, and we want to know about it.

## Report a problem

Please do not open an issue for it. Everybody could use the hole before it is closed.

Open the [private form](https://github.com/Musabnouman/dockyard/security/advisories/new) instead. You also find it in the **Security** tab as "Report a vulnerability". Only the maintainers can read it. If the form does not open for you, open an issue that says only that you have found something, without any detail, and we find a private way.

It helps to know:

- what somebody could do with it,
- the steps that show it,
- the version: `git rev-parse --short HEAD`.

## Which version

Dockyard is in early development and has no releases yet. Problems are repaired in the `main` branch.

## What counts

For example: to see or change a team without the right to do so, to sign in as somebody else, to find a password or key in git, in a log or in an image, to reach the database from outside its network rules, or to send a pull request that can change this repository or take something from its tests.

These are known and on purpose:

- **The demo password** is in this repository. The demo people exist only on your own computer, which nobody else can reach: everything listens on 127.0.0.1.
- **There is no encryption between browser and cluster** on your own computer. Dockyard is not ready to be put on the internet, and it does not claim to be.
- **Teams are separated, but not from hostile ones.** The README says more in [a note on isolation](README.md#a-note-on-isolation).
