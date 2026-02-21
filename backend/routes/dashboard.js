const express = require('express');
const database = require('../database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Get dashboard statistics
router.get('/stats', authenticateToken, (req, res) => {
    const db = database.getDatabase();
    
    // Get current active term
    db.get('SELECT * FROM terms WHERE is_active = 1', (err, activeTerm) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }

        const termId = activeTerm ? activeTerm.id : null;
        
        // Build queries based on user role
        let queries = [];
        
        if (req.user.role === 'admin' || req.user.role === 'headteacher') {
            // Admin and headteacher can see all stats
            queries = [
                // Total students
                'SELECT COUNT(*) as total_students FROM students WHERE status = "active"',
                // Total teachers
                'SELECT COUNT(*) as total_teachers FROM users WHERE role IN ("teacher", "headteacher")',
                // Total grades
                'SELECT COUNT(*) as total_grades FROM grades',
                // Total classes
                'SELECT COUNT(*) as total_classes FROM classes',
                // Total subjects
                'SELECT COUNT(*) as total_subjects FROM subjects'
            ];

            if (termId) {
                queries.push(
                    // Recent marks entered
                    `SELECT COUNT(*) as recent_marks 
                     FROM marks 
                     WHERE term_id = ? AND created_at >= datetime('now', '-7 days')`,
                    // Class performance averages
                    `SELECT 
                        c.class_name,
                        g.grade_name,
                        AVG(r.final_mark) as average_mark
                     FROM classes c
                     JOIN grades g ON c.grade_id = g.id
                     JOIN students s ON s.class_id = c.id
                     JOIN results r ON s.id = r.student_id AND r.term_id = ?
                     WHERE s.status = 'active'
                     GROUP BY c.id
                     ORDER BY average_mark DESC
                     LIMIT 5`
                );
            }

        } else if (req.user.role === 'teacher') {
            // Teachers can see their assigned subjects and related stats
            queries = [
                // Teacher's subjects
                `SELECT COUNT(*) as my_subjects 
                 FROM subjects 
                 WHERE teacher_id = ?`,
                // Students in teacher's classes
                `SELECT COUNT(DISTINCT s.id) as my_students
                 FROM students s
                 JOIN subjects sub ON s.grade_id = sub.grade_id
                 WHERE sub.teacher_id = ? AND s.status = 'active'`
            ];

            if (termId) {
                queries.push(
                    // Recent marks entered by this teacher
                    `SELECT COUNT(*) as my_recent_marks 
                     FROM marks m
                     JOIN subjects sub ON m.subject_id = sub.id
                     WHERE m.term_id = ? AND sub.teacher_id = ? AND m.created_at >= datetime('now', '-7 days')`,
                    // Teacher's subject performance
                    `SELECT 
                        sub.subject_name,
                        g.grade_name,
                        AVG(r.final_mark) as average_mark,
                        COUNT(s.id) as student_count
                     FROM subjects sub
                     JOIN grades g ON sub.grade_id = g.id
                     JOIN results r ON sub.id = r.subject_id AND r.term_id = ?
                     JOIN students s ON r.student_id = s.id AND s.status = 'active'
                     WHERE sub.teacher_id = ?
                     GROUP BY sub.id
                     ORDER BY average_mark DESC`
                );
            }
        } else {
            // Accounts role - limited view
            queries = [
                'SELECT COUNT(*) as total_students FROM students WHERE status = "active"',
                'SELECT COUNT(*) as total_classes FROM classes'
            ];
        }

        // Execute all queries
        let results = [];
        let completed = 0;
        let params = [];

        queries.forEach((query, index) => {
            let queryParams = [];
            
            if (query.includes('?')) {
                if (req.user.role === 'teacher') {
                    if (query.includes('teacher_id = ?')) {
                        queryParams = [req.user.id];
                    } else if (query.includes('term_id = ?')) {
                        if (query.includes('sub.teacher_id = ?')) {
                            queryParams = [termId, req.user.id];
                        } else {
                            queryParams = [termId, req.user.id];
                        }
                    }
                } else if (termId && (req.user.role === 'admin' || req.user.role === 'headteacher')) {
                    queryParams = [termId];
                }
            }

            if (query.includes('GROUP BY')) {
                // For aggregate queries
                db.all(query, queryParams, (err, rows) => {
                    if (err) {
                        console.error('Query error:', err);
                        results.push(null);
                    } else {
                        results.push(rows);
                    }
                    
                    completed++;
                    if (completed === queries.length) {
                        formatAndSendResults(results, req.user.role, activeTerm, res);
                    }
                });
            } else {
                // For single value queries
                db.get(query, queryParams, (err, row) => {
                    if (err) {
                        console.error('Query error:', err);
                        results.push(null);
                    } else {
                        results.push(row);
                    }
                    
                    completed++;
                    if (completed === queries.length) {
                        formatAndSendResults(results, req.user.role, activeTerm, res);
                    }
                });
            }
        });
    });
});

// Format and send dashboard results based on user role
function formatAndSendResults(results, role, activeTerm, res) {
    let dashboardData = {
        activeTerm,
        lastUpdated: new Date().toISOString()
    };

    if (role === 'admin' || role === 'headteacher') {
        dashboardData = {
            ...dashboardData,
            totalStudents: results[0]?.total_students || 0,
            totalTeachers: results[1]?.total_teachers || 0,
            totalGrades: results[2]?.total_grades || 0,
            totalClasses: results[3]?.total_classes || 0,
            totalSubjects: results[4]?.total_subjects || 0,
            recentMarks: results[5]?.recent_marks || 0,
            classPerformance: results[6] || []
        };
    } else if (role === 'teacher') {
        dashboardData = {
            ...dashboardData,
            mySubjects: results[0]?.my_subjects || 0,
            myStudents: results[1]?.my_students || 0,
            myRecentMarks: results[2]?.my_recent_marks || 0,
            subjectPerformance: results[3] || []
        };
    } else {
        dashboardData = {
            ...dashboardData,
            totalStudents: results[0]?.total_students || 0,
            totalClasses: results[1]?.total_classes || 0
        };
    }

    res.json(dashboardData);
}

// Get recent activity
router.get('/recent-activity', authenticateToken, (req, res) => {
    const { limit = 10 } = req.query;
    const db = database.getDatabase();
    
    let query = '';
    let params = [];

    if (req.user.role === 'admin' || req.user.role === 'headteacher') {
        query = `
            SELECT 
                'marks' as activity_type,
                m.created_at,
                u.first_name || ' ' || u.last_name as user_name,
                s.first_name || ' ' || s.last_name as student_name,
                sub.subject_name,
                t.term_name
            FROM marks m
            JOIN subjects sub ON m.subject_id = sub.id
            JOIN terms t ON m.term_id = t.id
            JOIN students s ON m.student_id = s.id
            JOIN users u ON sub.teacher_id = u.id
            ORDER BY m.created_at DESC
            LIMIT ?
        `;
        params = [parseInt(limit)];
    } else if (req.user.role === 'teacher') {
        query = `
            SELECT 
                'marks' as activity_type,
                m.created_at,
                s.first_name || ' ' || s.last_name as student_name,
                sub.subject_name,
                t.term_name
            FROM marks m
            JOIN subjects sub ON m.subject_id = sub.id
            JOIN terms t ON m.term_id = t.id
            JOIN students s ON m.student_id = s.id
            WHERE sub.teacher_id = ?
            ORDER BY m.created_at DESC
            LIMIT ?
        `;
        params = [req.user.id, parseInt(limit)];
    } else {
        // Accounts role - limited activity view
        query = `
            SELECT 
                'student' as activity_type,
                s.created_at,
                'New student registered' as description,
                s.first_name || ' ' || s.last_name as student_name
            FROM students s
            ORDER BY s.created_at DESC
            LIMIT ?
        `;
        params = [parseInt(limit)];
    }

    db.all(query, params, (err, activities) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(activities);
    });
});

// Get performance trends
router.get('/performance-trends', authenticateToken, authorizeRole(['admin', 'headteacher']), (req, res) => {
    const { gradeId, termId } = req.query;
    const db = database.getDatabase();
    
    let query = `
        SELECT 
            g.grade_name,
            c.class_name,
            AVG(r.final_mark) as average_mark,
            COUNT(s.id) as student_count,
            MIN(r.final_mark) as lowest_mark,
            MAX(r.final_mark) as highest_mark
        FROM grades g
        JOIN classes c ON c.grade_id = g.id
        JOIN students s ON s.class_id = c.id
        JOIN results r ON s.id = r.student_id
        WHERE s.status = 'active'
    `;
    
    let params = [];
    
    if (termId) {
        query += ' AND r.term_id = ?';
        params.push(termId);
    }
    
    if (gradeId) {
        query += ' AND g.id = ?';
        params.push(gradeId);
    }
    
    query += ' GROUP BY c.id ORDER BY g.grade_name, c.class_name';

    db.all(query, params, (err, trends) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(trends);
    });
});

// Get grade distribution
router.get('/grade-distribution', authenticateToken, (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.query;
    const db = database.getDatabase();
    
    let query = `
        SELECT 
            r.grade,
            COUNT(*) as count,
            ROUND(COUNT(*) * 100.0 / (SELECT COUNT(*) FROM results r2 WHERE r2.term_id = ?), 2) as percentage
        FROM results r
        JOIN students s ON r.student_id = s.id
        WHERE r.term_id = ? AND s.status = 'active'
    `;
    
    let params = [termId, termId];
    
    if (gradeId) {
        query += ' AND s.grade_id = ?';
        params.push(gradeId);
    }
    
    if (classId) {
        query += ' AND s.class_id = ?';
        params.push(classId);
    }
    
    if (subjectId) {
        query += ' AND r.subject_id = ?';
        params.push(subjectId);
    }
    
    query += ' GROUP BY r.grade ORDER BY r.grade';

    if (!termId) {
        return res.status(400).json({ error: 'Term ID is required' });
    }

    db.all(query, params, (err, distribution) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(distribution);
    });
});

module.exports = router;
