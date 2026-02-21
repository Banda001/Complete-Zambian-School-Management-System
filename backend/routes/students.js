const express = require('express');
const database = require('../database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Generate unique student ID
const generateStudentId = (grade, classId) => {
    const year = new Date().getFullYear();
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    return `${year}/${grade}/${classId}/${random}`;
};

// Get all students
router.get('/', authenticateToken, (req, res) => {
    const { grade, class: className, status } = req.query;
    let query = `
        SELECT s.*, g.grade_name, c.class_name 
        FROM students s 
        LEFT JOIN grades g ON s.grade_id = g.id 
        LEFT JOIN classes c ON s.class_id = c.id
        WHERE 1=1
    `;
    const params = [];

    if (grade) {
        query += ' AND s.grade_id = ?';
        params.push(grade);
    }

    if (className) {
        query += ' AND s.class_id = ?';
        params.push(className);
    }

    if (status) {
        query += ' AND s.status = ?';
        params.push(status);
    }

    query += ' ORDER BY s.last_name, s.first_name';

    const db = database.getDatabase();
    db.all(query, params, (err, students) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(students);
    });
});

// Get student by ID
router.get('/:id', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.get(
        `SELECT s.*, g.grade_name, c.class_name 
         FROM students s 
         LEFT JOIN grades g ON s.grade_id = g.id 
         LEFT JOIN classes c ON s.class_id = c.id 
         WHERE s.id = ?`,
        [req.params.id],
        (err, student) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            if (!student) {
                return res.status(404).json({ error: 'Student not found' });
            }
            res.json(student);
        }
    );
});

// Create new student (admin only)
router.post('/', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const {
        firstName,
        lastName,
        gender,
        gradeId,
        classId,
        dateOfBirth,
        enrollmentDate
    } = req.body;

    if (!firstName || !lastName || !gender || !gradeId || !classId) {
        return res.status(400).json({ error: 'All required fields must be provided' });
    }

    if (!['male', 'female'].includes(gender)) {
        return res.status(400).json({ error: 'Invalid gender' });
    }

    // Get grade and class info for student ID generation
    const db = database.getDatabase();
    
    db.get('SELECT grade_name FROM grades WHERE id = ?', [gradeId], (err, grade) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        
        db.get('SELECT class_name FROM classes WHERE id = ?', [classId], (err, classInfo) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }

            const studentId = generateStudentId(grade.grade_name.replace('Grade ', ''), classInfo.class_name);

            db.run(
                `INSERT INTO students 
                 (student_id, first_name, last_name, gender, grade_id, class_id, date_of_birth, enrollment_date) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [studentId, firstName, lastName, gender, gradeId, classId, dateOfBirth, enrollmentDate || new Date().toISOString().split('T')[0]],
                function(err) {
                    if (err) {
                        if (err.message.includes('UNIQUE constraint failed')) {
                            return res.status(400).json({ error: 'Student ID already exists' });
                        }
                        return res.status(500).json({ error: 'Failed to create student' });
                    }

                    res.status(201).json({
                        message: 'Student created successfully',
                        studentId: this.lastID,
                        studentNumber: studentId
                    });
                }
            );
        });
    });
});

// Update student (admin only)
router.put('/:id', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const {
        firstName,
        lastName,
        gender,
        gradeId,
        classId,
        dateOfBirth,
        status
    } = req.body;

    if (!firstName || !lastName || !gender || !gradeId || !classId) {
        return res.status(400).json({ error: 'All required fields must be provided' });
    }

    const db = database.getDatabase();
    
    db.run(
        `UPDATE students 
         SET first_name = ?, last_name = ?, gender = ?, grade_id = ?, class_id = ?, 
             date_of_birth = ?, status = ?, updated_at = CURRENT_TIMESTAMP 
         WHERE id = ?`,
        [firstName, lastName, gender, gradeId, classId, dateOfBirth, status, req.params.id],
        function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to update student' });
            }
            
            if (this.changes === 0) {
                return res.status(404).json({ error: 'Student not found' });
            }

            res.json({ message: 'Student updated successfully' });
        }
    );
});

// Delete student (admin only)
router.delete('/:id', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const db = database.getDatabase();
    
    db.run('DELETE FROM students WHERE id = ?', [req.params.id], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to delete student' });
        }
        
        if (this.changes === 0) {
            return res.status(404).json({ error: 'Student not found' });
        }

        res.json({ message: 'Student deleted successfully' });
    });
});

// Get grades
router.get('/grades/list', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.all('SELECT * FROM grades ORDER BY grade_name', (err, grades) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(grades);
    });
});

// Get classes by grade
router.get('/classes/by-grade/:gradeId', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.all(
        'SELECT * FROM classes WHERE grade_id = ? ORDER BY class_name',
        [req.params.gradeId],
        (err, classes) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(classes);
        }
    );
});

// Get all classes
router.get('/classes/list', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.all(
        `SELECT c.*, g.grade_name 
         FROM classes c 
         LEFT JOIN grades g ON c.grade_id = g.id 
         ORDER BY g.grade_name, c.class_name`,
        (err, classes) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(classes);
        }
    );
});

// Create new class (admin only)
router.post('/classes', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const { className, gradeId } = req.body;

    if (!className || !gradeId) {
        return res.status(400).json({ error: 'Class name and grade are required' });
    }

    const db = database.getDatabase();
    
    db.run(
        'INSERT INTO classes (class_name, grade_id) VALUES (?, ?)',
        [className, gradeId],
        function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(400).json({ error: 'Class already exists' });
                }
                return res.status(500).json({ error: 'Failed to create class' });
            }

            res.status(201).json({
                message: 'Class created successfully',
                classId: this.lastID
            });
        }
    );
});

module.exports = router;
