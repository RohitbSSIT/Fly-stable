\copy (SELECT id, name, code, description, display_order, is_active, created_at, updated_at FROM subjects ORDER BY display_order) TO 'seeds_data/exports/subjects.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, subject_id, name, description, display_order, is_active, created_at, updated_at, is_free FROM books ORDER BY subject_id, display_order) TO 'seeds_data/exports/books.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, book_id, title, display_order, created_at, updated_at FROM parts ORDER BY book_id, display_order) TO 'seeds_data/exports/parts.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, book_id, title, description, display_order, is_free, is_published, created_at, updated_at, part_id FROM modules ORDER BY book_id, display_order) TO 'seeds_data/exports/modules.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, module_id, content_type, title, description, content_text, file_url, thumbnail_url, external_url, table_data, display_order, is_published, created_at, updated_at, book_id FROM module_content_blocks ORDER BY book_id, module_id, display_order) TO 'seeds_data/exports/module_content_blocks.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, module_id, question_text, explanation, difficulty, category, is_free, is_active, created_at, updated_at, subject_id, book_id, section FROM questions ORDER BY subject_id, book_id, module_id, created_at) TO 'seeds_data/exports/questions.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');

\copy (SELECT id, question_id, option_text, option_key, is_correct, display_order FROM question_options ORDER BY question_id, display_order) TO 'seeds_data/exports/question_options.csv' WITH (FORMAT CSV, HEADER TRUE, ENCODING 'UTF8');
