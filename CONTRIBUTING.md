# Contributing to Dockyard

Thank you for being here. You do not need to know Kubernetes to help: most of Dockyard is Python, TypeScript and plain English, and one command starts all of it with a pretend company inside.

- **Try it, and say what was hard.** That helps as much as code. We have no report from a Mac yet.
- **You found a problem, or you have an idea?** There is a [short form](https://github.com/Musabnouman/dockyard/issues/new/choose) for each.
- **Take a small task.** Every [good first issue](https://github.com/Musabnouman/dockyard/issues?q=is%3Aissue%20state%3Aopen%20label%3A%22good%20first%20issue%22) says where to look and when it is done.
- **You plan something big?** Open an issue before you spend days on it. The [roadmap](README.md#roadmap) says what comes next.

## Your first change

1. **Install** Docker, uv, Node.js and Chrome. [There is one command for it](README.md#what-you-need) on Windows and on a Mac.
2. **[Make your own copy](https://github.com/Musabnouman/dockyard/fork)** of the repository, a fork, and start it:

   ```
   git clone https://github.com/YOUR-NAME/dockyard.git
   cd dockyard
   uv run scripts/dev.py
   ```

   The first start downloads what it needs and takes a few minutes. Then your browser opens Dockyard. Sign in as `carol@example.com` with the password `dockyard-demo`: Carol may do everything.
3. **Change something.** For a first try, open `web/src/pages/Activity.tsx`, replace the words "Every change, in order", save the file and look at the Activity page. It has already changed. The API restarts by itself as well.
4. **Test it** with `uv run scripts/check.py`. More about that below.
5. **Send it.** GitHub shows you a button for a pull request as soon as you have pushed your branch:

   ```
   git switch -c new-words-for-the-activity
   git commit -am "Say what this changes in one sentence"
   git push -u origin new-words-for-the-activity
   ```

## Tests

`uv run scripts/check.py` runs all of them. That takes ten minutes, so while you work, choose the part you need:

| `uv run scripts/check.py ...` | What it tests | On an old laptop |
|---|---|---|
| `style` | How the code is written, and that the pages fit the API | 20 seconds |
| `pages` | The pages in a real browser, with a pretend API | 40 seconds |
| `api` | The API and the backups, with a real database | 2 minutes |
| `journeys` | Everything together, the way a person uses it: real sign-in, real database | 8 minutes |

Add `--fix` and it first repairs what a program can repair: the format of the code, and after a change in the API its description and the types that the pages use.

You do not have to run everything. GitHub does, for every pull request, and there it also builds the whole platform in Kubernetes from nothing, works in it, makes a backup and puts it back. If it is your first pull request here, a maintainer has to start the tests: that keeps strangers from using GitHub's computers for something else.

## Where things are

| Folder | What is in it |
|---|---|
| `web/` | The pages: React, TypeScript, three.js. [`DESIGN.md`](web/DESIGN.md) has the rules for the look and the words |
| `api/` | The API: Python, FastAPI, PostgreSQL. `api/src/dockyard_api/access.py` decides who may do what |
| `gitops/` | What runs in the cluster. Argo CD makes the cluster equal to it |
| `scripts/` | Three commands: `dev.py` starts Dockyard, `check.py` tests it, `cluster.py` runs it in Kubernetes |
| `platform/`, `infra/` | The settings of Argo CD and of the cluster on your computer |

If you work on `gitops/`, start the cluster from your copy with `uv run scripts/cluster.py up`. It follows your copy and the branch you are on, once you have pushed it.

## What makes a pull request easy to accept

- **One thing at a time.** Two small ones are read sooner than one big one.
- **A repaired bug brings a test** that fails without the repair.
- **Words count.** Write them for somebody who is in a hurry and may not have grown up with English.
- **A new package needs a reason.** Each one is code by strangers that everybody here has to trust.
- **No passwords and no keys**, also not in tests and examples. The demo password is the only exception.
- **It is your work.** Send only what you made yourself or may pass on, and say where the rest comes from. Tools that write code are fine. Read, try and understand what they wrote before you send it.

One person looks after Dockyard at the moment, so an answer can take some days.

## The small print

What you send is under the [Apache License 2.0](LICENSE), like everything else here (section 5 of the licence). Everybody follows the [code of conduct](CODE_OF_CONDUCT.md). Please do not report a security problem in public: [SECURITY.md](SECURITY.md) says how.
