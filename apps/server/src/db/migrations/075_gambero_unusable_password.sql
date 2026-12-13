-- Rotate Gambero password hash away from the public bcrypt example.
-- The matching secret was discarded. Interactive login is also refused
-- in application code for this system account id.
UPDATE accounts
SET password_hash = '$2a$10$H0v2N8nyVoEF06wYJxbYFewDC1gJ.mvrf0Ha2F08VWSrx4DCdAWqu',
    updated_at = now()
WHERE id = 'a0000000-0000-4000-8000-000000000001';

DELETE FROM sessions
WHERE account_id = 'a0000000-0000-4000-8000-000000000001';
