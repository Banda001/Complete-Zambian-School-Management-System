const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const database = require('../database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Login endpoint
router.post('/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }

    const db = database.getDatabase();

    db.get(
        'SELECT * FROM users WHERE username = ?',
        [username],
        async (err, user) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }

            if (!user) {
                return res.status(401).json({ error: 'Invalid credentials' });
            }

            const isPasswordValid = await bcrypt.compare(password, user.password);
            if (!isPasswordValid) {
                return res.status(401).json({ error: 'Invalid credentials' });
            }

            const token = jwt.sign(
                { 
                    id: user.id, 
                    username: user.username, 
                    role: user.role,
                    firstName: user.first_name,
                    lastName: user.last_name
                },
                process.env.JWT_SECRET || 'your-secret-key',
                { expiresIn: '24h' }
            );

            res.json({
                token,
                user: {
                    id: user.id,
                    username: user.username,
                    role: user.role,
                    firstName: user.first_name,
                    lastName: user.last_name,
                    email: user.email
                }
            });
        }
    );
});

// Get current user info
router.get('/me', authenticateToken, (req, res) => {
    res.json({ user: req.user });
});

// Change password
router.put('/change-password', authenticateToken, async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current password and new password are required' });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters long' });
    }

    const db = database.getDatabase();

    db.get(
        'SELECT password FROM users WHERE id = ?',
        [req.user.id],
        async (err, user) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }

            const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
            if (!isCurrentPasswordValid) {
                return res.status(401).json({ error: 'Current password is incorrect' });
            }

            const hashedNewPassword = await bcrypt.hash(newPassword, 10);

            db.run(
                'UPDATE users SET password = ? WHERE id = ?',
                [hashedNewPassword, req.user.id],
                (err) => {
                    if (err) {
                        return res.status(500).json({ error: 'Failed to update password' });
                    }

                    res.json({ message: 'Password updated successfully' });
                }
            );
        }
    );
});

// Create user (admin only)
router.post('/users', authenticateToken, async (req, res) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { username, password, role, firstName, lastName, email } = req.body;

    if (!username || !password || !role || !firstName || !lastName) {
        return res.status(400).json({ error: 'All required fields must be provided' });
    }

    if (!['admin', 'teacher', 'headteacher', 'accounts'].includes(role)) {
        return res.status(400).json({ error: 'Invalid role' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const db = database.getDatabase();

    db.run(
        'INSERT INTO users (username, password, role, first_name, last_name, email) VALUES (?, ?, ?, ?, ?, ?)',
        [username, hashedPassword, role, firstName, lastName, email],
        function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(400).json({ error: 'Username already exists' });
                }
                return res.status(500).json({ error: 'Failed to create user' });
            }

            res.status(201).json({
                message: 'User created successfully',
                userId: this.lastID
            });
        }
    );
});

// Get all users (admin only)
router.get('/users', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const db = database.getDatabase();

    db.all(
        'SELECT id, username, role, first_name, last_name, email, created_at FROM users ORDER BY created_at DESC',
        (err, users) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }

            res.json(users);
        }
    );
});

module.exports = router;
