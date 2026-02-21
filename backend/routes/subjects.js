const express = require('express');
const database = require('../database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Get all subjects
router.get('/', authenticateToken, (req, res) => {
    const { gradeId, teacherId } = req.query;
    let query = `
        SELECT s.*, g.grade_name, u.first_name || ' ' || u.last_name as teacher_name 
        FROM subjects s 
        LEFT JOIN grades g ON s.grade_id = g.id 
        LEFT JOIN users u ON s.teacher_id = u.id
        WHERE 1=1
    `;
    const params = [];

    if (gradeId) {
        query += ' AND s.grade_id = ?';
        params.push(gradeId);
    }

    if (teacherId) {
        query += ' AND s.teacher_id = ?';
        params.push(teacherId);
    }

    query += ' ORDER BY g.grade_name, s.subject_name';

    const db = database.getDatabase();
    db.all(query, params, (err, subjects) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(subjects);
    });
});

// Get subject by ID
router.get('/:id', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.get(
        `SELECT s.*, g.grade_name, u.first_name || ' ' || u.last_name as teacher_name 
         FROM subjects s 
         LEFT JOIN grades g ON s.grade_id = g.id 
         LEFT JOIN users u ON s.teacher_id = u.id 
         WHERE s.id = ?`,
        [req.params.id],
        (err, subject) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            if (!subject) {
                return res.status(404).json({ error: 'Subject not found' });
            }
            res.json(subject);
        }
    );
});

// Create new subject (admin only)
router.post('/', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const { subjectName, gradeId, teacherId } = req.body;

    if (!subjectName || !gradeId) {
        return res.status(400).json({ error: 'Subject name and grade are required' });
    }

    const db = database.getDatabase();
    
    db.run(
        'INSERT INTO subjects (subject_name, grade_id, teacher_id) VALUES (?, ?, ?)',
        [subjectName, gradeId, teacherId || null],
        function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to create subject' });
            }

            res.status(201).json({
                message: 'Subject created successfully',
                subjectId: this.lastID
            });
        }
    );
});

// Update subject (admin only)
router.put('/:id', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const { subjectName, gradeId, teacherId } = req.body;

    if (!subjectName || !gradeId) {
        return res.status(400).json({ error: 'Subject name and grade are required' });
    }

    const db = database.getDatabase();
    
    db.run(
        'UPDATE subjects SET subject_name = ?, grade_id = ?, teacher_id = ? WHERE id = ?',
        [subjectName, gradeId, teacherId || null, req.params.id],
        function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to update subject' });
            }
            
            if (this.changes === 0) {
                return res.status(404).json({ error: 'Subject not found' });
            }

            res.json({ message: 'Subject updated successfully' });
        }
    );
});

// Delete subject (admin only)
router.delete('/:id', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const db = database.getDatabase();
    
    db.run('DELETE FROM subjects WHERE id = ?', [req.params.id], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to delete subject' });
        }
        
        if (this.changes === 0) {
            return res.status(404).json({ error: 'Subject not found' });
        }

        res.json({ message: 'Subject deleted successfully' });
    });
});

// Get subjects by grade
router.get('/by-grade/:gradeId', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.all(
        `SELECT s.*, u.first_name || ' ' || u.last_name as teacher_name 
         FROM subjects s 
         LEFT JOIN users u ON s.teacher_id = u.id 
         WHERE s.grade_id = ? 
         ORDER BY s.subject_name`,
        [req.params.gradeId],
        (err, subjects) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(subjects);
        }
    );
});

// Get subjects assigned to teacher
router.get('/my-subjects/:teacherId', authenticateToken, (req, res) => {
    // Only allow users to view their own subjects unless they're admin/headteacher
    if (req.user.role !== 'admin' && req.user.role !== 'headteacher' && req.user.id != req.params.teacherId) {
        return res.status(403).json({ error: 'Access denied' });
    }

    const db = database.getDatabase();
    
    db.all(
        `SELECT s.*, g.grade_name 
         FROM subjects s 
         LEFT JOIN grades g ON s.grade_id = g.id 
         WHERE s.teacher_id = ? 
         ORDER BY g.grade_name, s.subject_name`,
        [req.params.teacherId],
        (err, subjects) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(subjects);
        }
    );
});

// Get teachers for assignment
router.get('/teachers/list', authenticateToken, authorizeRole(['admin', 'headteacher']), (req, res) => {
    const db = database.getDatabase();
    
    db.all(
        'SELECT id, first_name, last_name, email FROM users WHERE role IN (?, ?) ORDER BY last_name, first_name',
        ['teacher', 'headteacher'],
        (err, teachers) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(teachers);
        }
    );
});

// Assign subject to teacher (admin only)
router.put('/:id/assign-teacher', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const { teacherId } = req.body;

    if (!teacherId) {
        return res.status(400).json({ error: 'Teacher ID is required' });
    }

    const db = database.getDatabase();
    
    // Verify teacher exists
    db.get(
        'SELECT id FROM users WHERE id = ? AND role IN (?, ?)',
        [teacherId, 'teacher', 'headteacher'],
        (err, teacher) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            
            if (!teacher) {
                return res.status(404).json({ error: 'Teacher not found' });
            }

            db.run(
                'UPDATE subjects SET teacher_id = ? WHERE id = ?',
                [teacherId, req.params.id],
                function(err) {
                    if (err) {
                        return res.status(500).json({ error: 'Failed to assign teacher' });
                    }
                    
                    if (this.changes === 0) {
                        return res.status(404).json({ error: 'Subject not found' });
                    }

                    res.json({ message: 'Teacher assigned successfully' });
                }
            );
        }
    );
});

module.exports = router;
