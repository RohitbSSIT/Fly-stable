# Fly Stable – Database Seed Data

This folder contains the CSV seed data exported from the Fly Stable development database.

The purpose of this seed system is to allow every team member to import the same curriculum, modules, learning content and question-bank data into their **own local PostgreSQL database**.

Each developer maintains their own local database. The seed files are shared through the GitHub repository.

---

## 1. Folder Structure

```text
seeds_data/
│
├── README.md
├── export_seed_data.sql
│
└── exports/
    ├── subjects.csv
    ├── books.csv
    ├── parts.csv
    ├── modules.csv
    ├── module_content_blocks.csv
    ├── questions.csv
    └── question_options.csv
```

### Exported Database Tables

| CSV File | Description |
|---|---|
| `subjects.csv` | Aviation subjects |
| `books.csv` | Books belonging to subjects |
| `parts.csv` | Parts belonging to books |
| `modules.csv` | Modules belonging to books and parts |
| `module_content_blocks.csv` | Module learning content, text, tables and media URLs |
| `questions.csv` | MCQ and other question records |
| `question_options.csv` | Options belonging to questions |

---

## 2. How to Export Local Database Data

This step is performed by the developer who maintains the latest seed data.

Whenever new subjects, books, modules, content or questions are added to the local database, export the updated data into CSV files.

### Prerequisites

- PostgreSQL installed.
- PostgreSQL command-line tools (`psql`) available.
- Local Fly Stable database running.
- Backend project configured correctly.

### Step 1: Open the backend project

Open PowerShell and navigate to the backend project:

```powershell
cd D:\flystable\fly-stable-backend
```

### Step 2: Run the export command

```powershell
psql -h localhost -p 5432 -U postgres -d "Fly-stable" -f ".\seeds_data\export_seed_data.sql"
```

**Note:** Replace the host, port, username and database name according to your local PostgreSQL configuration.

PostgreSQL will ask for your database password.

Do not store database passwords in the SQL file or GitHub repository.

### Step 3: Verify exported CSV files

Check the following folder:

```text
seeds_data/exports/
```

Make sure all seven CSV files are generated successfully.

### Step 4: Push updated seed data to GitHub

After exporting the latest data, review the changes and commit the CSV files.

```powershell
git status
```

Add the updated seed files:

```powershell
git add seeds_data/
```

Commit:

```powershell
git commit -m "chore(seed): update database seed data"
```

Push:

```powershell
git push
```

Other team members can now download the latest seed data using Git.

---

## 3. How Other Team Members Import Seed Data

Every team member can import the shared seed data into their own local PostgreSQL database.

**Important:** The import uses the database configured in that developer's own `.env` file. It does not connect to another developer's local database.

### Step 1: Get the latest backend code

Clone the repository if you have not already done so.

Otherwise, navigate to your existing backend folder and pull the latest changes:

```powershell
git pull
```

### Step 2: Configure your local database

Create your own PostgreSQL database.

Example database name:

```text
Fly-stable
```

Configure your local `.env` file with your own database credentials and the database connection settings expected by the backend.

**Do not copy another developer's `.env` file or commit your own `.env` file to GitHub.**

### Step 3: Activate the virtual environment

```powershell
.\venv\Scripts\Activate.ps1
```

### Step 4: Install dependencies

```powershell
pip install -r requirements.txt
```

### Step 5: Apply database migrations

Run:

```powershell
alembic upgrade head
```

This creates or updates all required database tables and relationships.

### Step 6: Import seed data

**Current CSV importer command:**

```powershell
python -m app.import_seed_data
```

This imports the CSV content into the local database.

The importer processes the tables in the correct dependency order:

1. Subjects
2. Books
3. Parts
4. Modules
5. Module Content Blocks
6. Questions
7. Question Options

### Step 7: Verify imported data

Connect to your local PostgreSQL database and check the record counts.

Expected source record counts:

| Table | Expected Records |
|---|---:|
| Subjects | 6 |
| Books | 19 |
| Parts | 48 |
| Modules | 259 |
| Module Content Blocks | 1,602 |
| Questions | 4,080 |
| Question Options | 16,320 |
| **Total** | **22,334** |

Your local database should contain the corresponding records after a successful import.

---

## 4. Important Import Rules

- Always run `alembic upgrade head` before importing seed data.
- Make sure your `.env` points to the correct local database.
- The current CSV importer expects the seven destination content tables to be empty.
- It does not merge, overwrite or update existing content.
- The import uses a database transaction. If an import fails, the transaction is rolled back.
- Do not run the importer against a database containing content you need to preserve.
- Keep the CSV files updated in GitHub whenever shared seed data changes.

### Media and External URLs

The CSV files preserve media URL values such as:

- `file_url`
- `thumbnail_url`
- `external_url`

They do not copy the actual files. Any referenced media must remain available at its original storage location.

---

## 5. Existing Demo Seeder

The existing demo seeder is:

```powershell
python -m app.seed_demo
```

It handles existing demo data such as:

- Demo accounts
- Subscription plans
- Mentorship purposes
- Rental demo products
- Existing curriculum and question seeding

The CSV importer is currently a separate command:

```powershell
python -m app.import_seed_data
```

**The two seed processes must be deliberately integrated and tested before using them as one command**, because their curriculum and question data can overlap.

### Intended Final Team Workflow

After the CSV importer is integrated into the existing demo seeder and verified, the intended commands for every team member will be:

```powershell
alembic upgrade head
python -m app.seed_demo
```

The final combined seeder should:

1. Preserve existing demo-seeding functionality.
2. Import shared CSV curriculum and question data.
3. Avoid duplicate records.
4. Use the developer's own local database.
5. Handle errors safely.
6. Leave unrelated backend code unchanged.

---

## 6. Summary

The goal is to maintain one shared source of seed data in GitHub.

The developer who maintains the content exports the latest local database records into CSV files and pushes them to the repository.

Other developers pull the latest repository changes, configure their own local PostgreSQL database and import the shared data.

This ensures that all team members work with consistent Fly Stable curriculum, learning content and question-bank data without manually entering the same records into their databases.

**Repository:** `flystable123/fly-stable-backend`