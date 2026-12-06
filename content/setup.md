Do this once, before Day 1. It takes about an hour, most of it waiting for installers. At the end, one command checks that everything works. If the check says **Ready**, you will not need to install anything else for the next 100 days.

## What you will install

| Tool | What it is for | First needed |
|---|---|---|
| Git and a GitHub account | your own copy of the course code, saved online every day | Day 1 |
| Python 3.13 and the packages in `requirements.txt` | data engineering, statistics, causal inference; dbt builds the warehouse | Day 1 |
| The course data | a synthetic Ontario–Quebec population, made by one script (about 320 MB) | Day 1 |
| R 4.5 or later and 43 R packages | economic evaluation, decision models, evidence synthesis | Day 8 |
| VS Code | the editor for Python, R, SQL and Quarto files | Day 1 |
| Quarto | reports in HTML, Word and PDF | Day 93 |
| LibreOffice *(optional)* | recalculates the Excel workbooks to check them against R | Days 58, 60, 70, 80, 98 |
| Poppler *(optional)* | turns PDF pages into pictures | Days 93, 98, 100 |
| SAS OnDemand for Academics | SAS in your browser; free for learners, nothing to install | Day 9 and the module capstones |

## Choose where you will work

| | **Option A: GitHub Codespaces** | **Option B: your Windows PC** |
|---|---|---|
| What it is | a ready-made computer in the cloud, opened in your browser | everything installed on your own laptop |
| Installing | nothing: the course sets it up for you | one script, about an hour |
| Works on | any computer with a browser, including a Chromebook or a work laptop | Windows 10 or 11, with permission to install programs |
| Cost | free for about 60 hours a month (see below) | free |
| Internet | needed all the time | only to install |

**Not sure? Start with Option A.** You can switch later: your work lives on GitHub, so you can open it in either place.

---

## Step 1: GitHub account and your own copy of the course

1. Create a free account at [github.com](https://github.com/signup), with a personal email you will keep after the course.
2. Open the course repository: COURSE_REPO_URL
3. Click **Use this template → Create a new repository** (or **Fork** if you don't see that button).
4. Name it `corridor-health`, choose **Private**, and click **Create repository**.

From now on, "your repository" means `github.com/YOUR-NAME/corridor-health`. You will save your work to it at the end of every day.

---

## Step 2, option A: GitHub Codespaces

The repository contains a `.devcontainer` folder that describes the whole environment: Python 3.13, R 4.5 with every package, Quarto, LibreOffice and Poppler. Codespaces builds it for you.

**A1. Create your codespace.** On your repository's page, click the green **Code** button → **Codespaces** tab → **Create codespace on main**. Keep the default machine (2 cores, 8 GB of memory).

**A2. Wait for the first build (15 to 25 minutes).** VS Code opens in your browser while the codespace is built. A terminal shows the progress: R packages, then the Python environment, then the course data. Leave the tab open. The last step prints a setup check that ends with **Ready**.

**A3. Check.** Open a terminal (**Terminal → New Terminal**) and run:

```text
python tools/check_setup.py
```

Every required line should say `OK`. The prompt starts with `(.venv)`, which means the course's Python environment is active.

**A4. Every day after that.** Go to [github.com/codespaces](https://github.com/codespaces) and click your codespace. It reopens in about 30 seconds, with your files, the data and every package as you left them.

**A5. Save your free hours.** A free personal account includes 120 core hours and 15 GB of storage a month. On the default 2-core machine, that is 60 hours of work a month.

- When you finish for the day, stop the codespace: in [github.com/codespaces](https://github.com/codespaces), click **⋯ → Stop codespace**. A codespace also stops by itself after 30 minutes without activity.
- **Commit and push every day** (Step 4). A codespace you have not opened for 30 days is deleted automatically, together with any work you did not push.
- On 5-hour course days the free hours last about 12 days a month. For more, upgrade to GitHub Pro (180 core hours a month; free for students through GitHub Education), or do the R-heavy days on your PC.

You can skip option B: go to Step 3.

---

## Step 2, option B: your Windows PC

You need Windows 10 or 11, about 10 GB of free disk space, and permission to install programs (Windows will ask you to approve some installers).

**B1. Make a folder outside OneDrive.** OneDrive locks and uploads files while the scripts are writing them, which causes strange errors. Open **PowerShell** (Start menu → type *PowerShell*) and run:

```text
mkdir C:\dev
cd C:\dev
```

**B2. Install Git and download your repository.**

```text
winget install -e --id Git.Git
```

Close PowerShell, open it again (so it finds the new `git`), then:

```text
cd C:\dev
git clone https://github.com/YOUR-NAME/corridor-health.git
cd corridor-health
```

The first time, a GitHub window asks you to sign in.

**B3. Run the setup script.**

```text
powershell -ExecutionPolicy Bypass -File setup\windows_setup.ps1
```

It takes 30 to 60 minutes and does seven things, telling you which step it is on:

1. installs Python 3.13, R, Quarto, VS Code, LibreOffice and Poppler with `winget` (approve the Windows prompts);
2. adds R, LibreOffice and Poppler to your PATH, and sets `RSCRIPT` and `PYTHONUTF8`;
3. creates the Python environment `.venv` and installs `requirements.txt`;
4. installs the 43 R packages;
5. generates the course data (about 3 minutes);
6. installs the VS Code extensions for Python, R and Quarto;
7. runs the setup check.

It is safe to run again if anything fails: it skips what is already done.

**B4. Allow the Python environment to start (once).**

```text
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Answer `Y`. This lets PowerShell run the activation script that the setup created on your computer.

**B5. Open the course in VS Code and check.** Close PowerShell. Open **VS Code → File → Open Folder → C:\dev\corridor-health**. Accept the suggestion to install the recommended extensions. Open a terminal (**Terminal → New Terminal**) and run:

```text
.venv\Scripts\Activate.ps1
python tools/check_setup.py
```

The prompt now starts with `(.venv)`, and the check should end with **Ready**.

<details><summary>If winget is not available, or you prefer to install by hand</summary>

Install these with their default options:

| Program | Where | Note |
|---|---|---|
| Git | [git-scm.com](https://git-scm.com/download/win) | |
| Python 3.13 | [python.org/downloads](https://www.python.org/downloads/windows/) | tick **Add python.exe to PATH** |
| R | [cran.r-project.org](https://cran.r-project.org/bin/windows/base/) | |
| Quarto | [quarto.org](https://quarto.org/docs/get-started/) | |
| VS Code | [code.visualstudio.com](https://code.visualstudio.com/) | |
| LibreOffice (optional) | [libreoffice.org](https://www.libreoffice.org/download/download-libreoffice/) | |
| Poppler (optional) | [github.com/oschwartz10612/poppler-windows](https://github.com/oschwartz10612/poppler-windows/releases) | unzip to `C:\dev\poppler` |

Then, in a new PowerShell in `C:\dev\corridor-health` (replace `R-4.x.x` with your version):

```text
setx RSCRIPT "C:\Program Files\R\R-4.x.x\bin\Rscript.exe"
setx PYTHONUTF8 1
py -3.13 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
& "C:\Program Files\R\R-4.x.x\bin\Rscript.exe" setup/install_r_packages.R
.venv\Scripts\python data/make_data.py
```

Add `C:\Program Files\R\R-4.x.x\bin`, `C:\Program Files\LibreOffice\program` and Poppler's `Library\bin` folder to your PATH (Start → *Edit environment variables for your account* → Path → New). Then run B4 and B5.

</details>

---

## Step 3: the setup check

Both options end with the same check. It looks like this (paths differ):

```text
Course setup check - Windows 11, folder C:\dev\corridor-health

  [      OK] Python 3.13                          3.13.x at C:\dev\corridor-health\.venv\Scripts\python.exe
  [      OK] running inside the course's .venv    C:\dev\corridor-health\.venv
  [      OK] Python packages (requirements.txt)   all installed
  [      OK] UTF-8 mode for Python files          on
  [      OK] dbt (Day 4)                          C:\dev\corridor-health\.venv\Scripts\dbt.exe
  [      OK] R (Rscript)                          C:\Program Files\R\R-4.x.x\bin\Rscript.exe
  [      OK] R version 4.5 or later               4.x.x
  [      OK] R packages (setup/r_packages.txt)    all installed
  [      OK] Quarto (Days 93-100: reports)        1.x.x
  [      OK] Git                                  git version 2.x
  [      OK] LibreOffice (Days 58, 60, 70, 80, 98: recalculates Excel files)
  [      OK] Poppler pdftoppm (Days 93, 98, 100: pictures of PDFs)
  [optional] Chrome or Edge (Day 94: app screenshot)
  [      OK] course data (python data/make_data.py)   88 files in data/
  [      OK] free disk space                      40 GB

Ready: everything required is installed.
```

- `MISSING` means a required item is not there. The line below it says how to fix it; fix it, then run the check again.
- `optional` items are needed on a few days only, and the scripts for those days tell you if they are missing.

---

## Step 4: your daily routine

1. **Open your environment.** Codespaces: [github.com/codespaces](https://github.com/codespaces). Windows: VS Code → your folder → new terminal → `.venv\Scripts\Activate.ps1`.
2. **Update your copy** if the course repository has changed (your instructor will say): `git pull`.
3. **Read the day's lesson** on this site and run its scripts **from the course folder**, the one with `requirements.txt` (the scripts use paths relative to it):

```text
python day05/case_definitions.py      a Python script
Rscript day41/bookshelf.R             an R script (from Day 8)
python tools/run_all.py day05         every script of a day; output saved in outputs/day05/
```

4. **Save your work to GitHub** at the end of the day:

```text
git add .
git commit -m "Day 5: case definitions"
git push
```

Files with person-level data (the cohort and cost files, `m2/`, `m3/`, `data/`) are listed in `.gitignore` and are never uploaded. Leave it that way.

A few days have one extra step, described in their lesson: Day 4 builds the warehouse with `dbt`; Days 9, 10, 20, 30, 40, 60, 80, 90 and 100 use SAS; Day 91 runs the pipeline with `targets`.

---

## SAS OnDemand for Academics

SAS runs in your browser, so there is nothing to install. SAS offers SAS OnDemand for Academics: Studio free of charge to independent learners.

1. Register at [welcome.oda.sas.com](https://welcome.oda.sas.com) (choose the independent learner option) and sign in to **SAS Studio**.
2. On a SAS day, run the day's `build_sas_extract.py` first. It writes CSV files to `sas_extract/`. Download them (Codespaces: right-click → **Download**) and upload them to a `sas_extract` folder in SAS Studio (you have up to 5 GB).
3. Open the day's `.sas` program in SAS Studio, change the `%let path = ...` line to your SAS Studio folder, and run it. Compare with the day's `expected_sas.py` output.

The course data are synthetic, so they can be uploaded. Never upload real health data to a cloud service without the data custodian's approval.

---

## Troubleshooting

| Message or problem | Fix |
|---|---|
| `Activate.ps1 cannot be loaded because running scripts is disabled` | Run B4 (`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`), then open a new terminal. |
| `'Rscript' is not recognized` or `'quarto' is not recognized` | Close **all** terminals and VS Code windows and open them again; new PATH settings apply only to new windows. If it persists, run the setup script again. |
| `py` or `python` not found, or the Microsoft Store opens | Install Python 3.13 (`winget install -e --id Python.Python.3.13`), then in Windows Settings → Apps → Advanced app settings → App execution aliases, turn off the two *python.exe* aliases. |
| An R package says it needs compilation, or *Rtools is required* | Install Rtools for your R version (`winget install -e --id RProject.Rtools`; check that its version matches your R, e.g. Rtools45 for R 4.5), then run `Rscript setup/install_r_packages.R` again. |
| `UnicodeDecodeError` or garbled French accents | Run `setx PYTHONUTF8 1` and open a new terminal. |
| `PermissionError` or a file is "in use" | Close the file in Excel or other programs; make sure the course folder is not in OneDrive. |
| `FileNotFoundError: data/...` | Run scripts from the course folder (`cd C:\dev\corridor-health`), and generate the data if needed: `python data/make_data.py`. |
| `soffice` or `pdftoppm` not found | Optional tools: install LibreOffice or Poppler (B3 does it) and open a new terminal. Other days work without them. |
| Codespace: "You have used your included usage" | Wait for next month, upgrade to GitHub Pro (or Education), or continue on your PC: `git push` in the codespace, `git pull` on the PC. |
| The codespace build failed | On the Codespaces page: **⋯ → Rebuild container**. If that fails, delete the codespace (after pushing your work) and create a new one. |

---

## On a Mac or Linux?

The course works the same way. Install Git, Python 3.13, R 4.5 and Quarto (Mac: from their websites or with Homebrew; Ubuntu: `apt` for Git, LibreOffice and `poppler-utils`), then, in the course folder:

```text
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
Rscript setup/install_r_packages.R
python data/make_data.py
python tools/check_setup.py
```
