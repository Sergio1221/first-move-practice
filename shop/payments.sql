CREATE TABLE payments (
    order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    method TEXT NOT NULL CHECK (method IN ('arrival', 'test')),
    status TEXT NOT NULL CHECK (
        (method = 'arrival' AND status = 'pending') OR
        (method = 'test' AND status IN ('demo_paid', 'demo_declined'))
    ),
    amount INTEGER NOT NULL CHECK (amount > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
