const jwt = require('jsonwebtoken');
const database = require('../database');

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key', (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};

const authorizeRole = (roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        next();
    };
};

const checkTeacherSubject = async (req, res, next) => {
    try {
        if (req.user.role === 'admin' || req.user.role === 'headteacher') {
            return next();
        }

        const { subjectId } = req.params;
        const db = database.getDatabase();

        db.get(
            'SELECT teacher_id FROM subjects WHERE id = ?',
            [subjectId],
            (err, subject) => {
                if (err) {
                    return res.status(500).json({ error: 'Database error' });
                }

                if (!subject) {
                    return res.status(404).json({ error: 'Subject not found' });
                }

                if (subject.teacher_id !== req.user.id) {
                    return res.status(403).json({ error: 'You are not assigned to this subject' });
                }

                next();
            }
        );
    } catch (error) {
        res.status(500).json({ error: 'Server error' });
    }
};

module.exports = {
    authenticateToken,
    authorizeRole,
    checkTeacherSubject
};
