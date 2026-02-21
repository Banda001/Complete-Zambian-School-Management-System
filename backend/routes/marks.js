const express = require('express');
const database = require('../database');
const { authenticateToken, authorizeRole, checkTeacherSubject } = require('../middleware/auth');

const router = express.Router();

// Get marks for a specific class, subject, and term
router.get('/class-marks', authenticateToken, (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.query;

    if (!gradeId || !classId || !subjectId || !termId) {
        return res.status(400).json({ error: 'Grade, class, subject, and term are required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            s.id as student_id,
            s.student_id as student_number,
            s.first_name,
            s.last_name,
            m.test_score,
            m.assignment_score,
            m.quiz_score,
            m.midterm_score,
            m.final_exam_score,
            m.created_at,
            m.updated_at
        FROM students s
        LEFT JOIN marks m ON s.id = m.student_id AND m.subject_id = ? AND m.term_id = ?
        WHERE s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
        ORDER BY s.last_name, s.first_name
    `;

    db.all(query, [subjectId, termId, gradeId, classId], (err, marks) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(marks);
    });
});

// Get marks for a specific student
router.get('/student/:studentId', authenticateToken, (req, res) => {
    const { termId } = req.query;
    const studentId = req.params.studentId;

    if (!termId) {
        return res.status(400).json({ error: 'Term ID is required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            m.*,
            sub.subject_name,
            sub.id as subject_id,
            t.term_name
        FROM marks m
        JOIN subjects sub ON m.subject_id = sub.id
        JOIN terms t ON m.term_id = t.id
        WHERE m.student_id = ? AND m.term_id = ?
        ORDER BY sub.subject_name
    `;

    db.all(query, [studentId, termId], (err, marks) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(marks);
    });
});

// Save or update marks for multiple students
router.post('/save-marks', authenticateToken, (req, res) => {
    const { gradeId, classId, subjectId, termId, marks } = req.body;

    if (!gradeId || !classId || !subjectId || !termId || !marks || !Array.isArray(marks)) {
        return res.status(400).json({ error: 'All required fields must be provided' });
    }

    // Check if user is authorized to enter marks for this subject
    if (req.user.role === 'teacher') {
        const db = database.getDatabase();
        db.get(
            'SELECT teacher_id FROM subjects WHERE id = ?',
            [subjectId],
            (err, subject) => {
                if (err) {
                    return res.status(500).json({ error: 'Database error' });
                }
                
                if (!subject || subject.teacher_id !== req.user.id) {
                    return res.status(403).json({ error: 'You are not assigned to this subject' });
                }
                
                saveMarks();
            }
        );
    } else {
        saveMarks();
    }

    function saveMarks() {
        const db = database.getDatabase();
        let completed = 0;
        let errors = [];

        marks.forEach((markData, index) => {
            const {
                studentId,
                testScore = 0,
                assignmentScore = 0,
                quizScore = 0,
                midtermScore = 0,
                finalExamScore = 0
            } = markData;

            // Validate scores
            if (testScore < 0 || testScore > 100 ||
                assignmentScore < 0 || assignmentScore > 100 ||
                quizScore < 0 || quizScore > 100 ||
                midtermScore < 0 || midtermScore > 100 ||
                finalExamScore < 0 || finalExamScore > 100) {
                errors.push(`Invalid scores for student at index ${index}`);
                completed++;
                return;
            }

            const query = `
                INSERT OR REPLACE INTO marks 
                (student_id, subject_id, term_id, test_score, assignment_score, quiz_score, midterm_score, final_exam_score, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `;

            db.run(query, [studentId, subjectId, termId, testScore, assignmentScore, quizScore, midtermScore, finalExamScore], function(err) {
                if (err) {
                    errors.push(`Failed to save marks for student ${studentId}: ${err.message}`);
                }

                completed++;
                if (completed === marks.length) {
                    if (errors.length > 0) {
                        return res.status(400).json({ error: 'Some marks failed to save', details: errors });
                    }

                    // Trigger calculation engine after saving marks
                    require('./results').calculateResultsForClass(gradeId, classId, subjectId, termId);
                    
                    res.json({ message: 'Marks saved successfully' });
                }
            });
        });
    }
});

// Get marks summary for a class
router.get('/summary', authenticateToken, (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.query;

    if (!gradeId || !classId || !subjectId || !termId) {
        return res.status(400).json({ error: 'All parameters are required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            COUNT(*) as total_students,
            COUNT(m.id) as students_with_marks,
            AVG(CAST(m.test_score AS REAL)) as avg_test_score,
            AVG(CAST(m.assignment_score AS REAL)) as avg_assignment_score,
            AVG(CAST(m.quiz_score AS REAL)) as avg_quiz_score,
            AVG(CAST(m.midterm_score AS REAL)) as avg_midterm_score,
            AVG(CAST(m.final_exam_score AS REAL)) as avg_final_exam_score
        FROM students s
        LEFT JOIN marks m ON s.id = m.student_id AND m.subject_id = ? AND m.term_id = ?
        WHERE s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
    `;

    db.get(query, [subjectId, termId, gradeId, classId], (err, summary) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(summary);
    });
});

// Delete marks (admin only)
router.delete('/:studentId/:subjectId/:termId', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const { studentId, subjectId, termId } = req.params;

    const db = database.getDatabase();
    
    db.run(
        'DELETE FROM marks WHERE student_id = ? AND subject_id = ? AND term_id = ?',
        [studentId, subjectId, termId],
        function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to delete marks' });
            }

            res.json({ message: 'Marks deleted successfully' });
        }
    );
});

// Get terms
router.get('/terms/list', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.all('SELECT * FROM terms ORDER BY academic_year DESC, term_name', (err, terms) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(terms);
    });
});

// Get active term
router.get('/terms/active', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    db.get('SELECT * FROM terms WHERE is_active = 1', (err, term) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(term);
    });
});

// Set active term (admin only)
router.put('/terms/:id/set-active', authenticateToken, authorizeRole(['admin']), (req, res) => {
    const db = database.getDatabase();
    
    // First, set all terms to inactive
    db.run('UPDATE terms SET is_active = 0', (err) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to update terms' });
        }

        // Then set the specified term to active
        db.run(
            'UPDATE terms SET is_active = 1 WHERE id = ?',
            [req.params.id],
            function(err) {
                if (err) {
                    return res.status(500).json({ error: 'Failed to set active term' });
                }
                
                if (this.changes === 0) {
                    return res.status(404).json({ error: 'Term not found' });
                }

                res.json({ message: 'Active term set successfully' });
            }
        );
    });
});

module.exports = router;
