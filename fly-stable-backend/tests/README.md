# Fly Stable — How to run and read the tests

## 1. What is in this folder

| File | What it tests |
|---|---|
| `conftest.py` | Shared setup: safe test database, test client, users, login headers, `factory` for test data, fake OTP outbox |
| `helpers.py` | `DEFAULT_PASSWORD` and `auth_headers(user)` |
| `test_auth.py` | Signup, OTP verify, login, lockout, tokens, refresh/logout, change/reset password, roles |
| `test_subjects.py` | Subject list/CRUD, duplicate code, validation, admin-only |
| `test_books.py` | Book belongs to subject, no cross-subject leak, two-books rule |
| `test_modules.py` | Module belongs to book, ordering, drafts hidden, URL tampering |
| `test_learning_content.py` | Content blocks, study materials, paid-content access |
| `test_questions.py` | MCQ questions and A–D options |
| `test_exams.py` | Mock exams, attempts, answers, ownership, scoring, timer |
| `test_rentals.py` | Products, price × qty × days, deposit, stock, ownership |
| `test_mentorship.py` | Mentors, slots, bookings, cancel, status rules |
| `test_orders.py` | Order ownership and admin status rules |
| `test_payments.py` | Payment safety while Razorpay is postponed |
| `test_news_entitlements_students.py` | News, entitlements, student profiles |
| `test_migrations.py` | `alembic upgrade head` on an empty schema matches the models |
| `test_api_wiring.py`, `test_auth_flows.py` | Older unit tests (no database needed) |

## 2. One-time setup

Git Bash:
```bash
cd /d/flystable/fly-stable-backend
source venv/Scripts/activate
pip install -r requirements-dev.txt
```
PowerShell:
```powershell
cd D:\flystable\fly-stable-backend
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

### Create a separate test database

You need a PostgreSQL server on your own machine (PostgreSQL installer or
Docker). **Never use the AWS RDS database for tests.**

```powershell
# Option A: local PostgreSQL already installed
psql -U postgres -h localhost -c "CREATE DATABASE flystable_test;"

# Option B: Docker
docker run --name flystable-test-db -e POSTGRES_PASSWORD=testpass -p 5433:5432 -d postgres:16
docker exec -it flystable-test-db psql -U postgres -c "CREATE DATABASE flystable_test;"
```

### Tell the tests where the test database is

The project uses the pg8000 driver, so the URL starts with `postgresql+pg8000://`.
The setting lasts only for the current terminal window.

```bash
# Git Bash
export TEST_DATABASE_URL="postgresql+pg8000://postgres:testpass@localhost:5433/flystable_test"
```
```powershell
# PowerShell
$env:TEST_DATABASE_URL = "postgresql+pg8000://postgres:testpass@localhost:5433/flystable_test"
```

Safety rules built into `conftest.py`:
- the database name **must end with `_test`**;
- AWS RDS hosts are refused;
- the same host + database as your `.env` is refused;
- every test is rolled back, so the test database stays empty.

## 3. Run the tests

```bash
python -m pytest                                  # everything
python -m pytest tests/test_books.py              # one file
python -m pytest tests/test_books.py -k third     # tests whose name contains "third"
python -m pytest -x                               # stop at the first failure
python -m pytest -v                               # one line per test
python -m pytest --runxfail                       # show WHY each known bug fails
```

Without `TEST_DATABASE_URL`, database tests are **skipped** and only the
unit tests run.

## 4. How to read the result

```
186 passed, 2 skipped, 16 xfailed
```

| Word | Meaning | What you do |
|---|---|---|
| passed | Behaviour is correct | Nothing |
| failed | Something broke | Read the error; fix the code (not the test) |
| xfailed | **Known bug** from the audit (reason shows HIGH-01, MED-02, …) | Fix later in Phase 4 |
| XPASS (strict → shown as failed) | A known bug is now fixed | Remove the `@pytest.mark.xfail(...)` line above that test |
| skipped | Feature not built yet (Razorpay, order creation) or no test DB | Nothing for now |

## 5. How one test works (example)

```python
def test_module_of_another_book_cannot_be_opened_by_changing_the_url(client, factory):
    subject = factory.subject()                       # 1. Arrange: create data
    book_1, book_2 = factory.book(subject), factory.book(subject, name="Book 2")
    module_of_book_2 = factory.module(book_2)

    wrong = client.get(f"/api/books/{book_1.id}/modules/{module_of_book_2.id}")  # 2. Act
    right = client.get(f"/api/books/{book_2.id}/modules/{module_of_book_2.id}")

    assert wrong.status_code == 404                   # 3. Assert: check the result
    assert right.status_code == 200
```

- `client` sends HTTP requests to the app without starting a server.
- `factory` inserts rows straight into the test database.
- `student_headers` / `admin_headers` are ready-made login headers.

## 6. Writing a new test

1. Pick the file for the feature, e.g. `test_modules.py`.
2. Name it `test_<what should happen>`.
3. Arrange data with `factory`, call the API with `client`, then `assert`
   the status code **and** the important data (and the database row when
   something is saved).
4. For a known bug, describe the correct behaviour and add
   `@pytest.mark.xfail(reason="ID: short reason")`.

## 7. Manual check in Swagger (optional)

```bash
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/docs, log in with `/api/auth/login`, click
**Authorize**, then try the same requests as the tests.
