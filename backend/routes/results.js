const express = require('express');
const database = require('../database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Grade assignment function
const assignGrade = (mark) => {
    if (mark >= 80) return 'A';
    if (mark >= 70) return 'B';
    if (mark >= 60) return 'C';
    if (mark >= 50) return 'D';
    if (mark >= 40) return 'E';
    return 'F';
};

// Calculate CA total and percentage
const calculateCA = (testScore, assignmentScore, quizScore, midtermScore) => {
    const caTotal = testScore + assignmentScore + quizScore + midtermScore;
    const caPercentage = (caTotal / 400) * 100; // Convert to percentage (max 400 marks)
    return { caTotal, caPercentage };
};

// Calculate final mark using Zambia-style weighting
const calculateFinalMark = (caPercentage, finalExamScore) => {
    return (caPercentage * 0.4) + (finalExamScore * 0.6);
};

// Calculate results for a specific class, subject, and term
const calculateResultsForClass = (gradeId, classId, subjectId, termId) => {
    return new Promise((resolve, reject) => {
        const db = database.getDatabase();
        
        // Get all students with their marks for this subject and term
        const query = `
            SELECT 
                s.id as student_id,
                s.first_name,
                s.last_name,
                COALESCE(m.test_score, 0) as test_score,
                COALESCE(m.assignment_score, 0) as assignment_score,
                COALESCE(m.quiz_score, 0) as quiz_score,
                COALESCE(m.midterm_score, 0) as midterm_score,
                COALESCE(m.final_exam_score, 0) as final_exam_score
            FROM students s
            LEFT JOIN marks m ON s.id = m.student_id AND m.subject_id = ? AND m.term_id = ?
            WHERE s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
            ORDER BY s.last_name, s.first_name
        `;

        db.all(query, [subjectId, termId, gradeId, classId], (err, students) => {
            if (err) {
                return reject(err);
            }

            const results = [];
            
            students.forEach(student => {
                const { caTotal, caPercentage } = calculateCA(
                    student.test_score,
                    student.assignment_score,
                    student.quiz_score,
                    student.midterm_score
                );
                
                const finalMark = calculateFinalMark(caPercentage, student.final_exam_score);
                const grade = assignGrade(finalMark);

                results.push({
                    student_id: student.student_id,
                    subject_id: subjectId,
                    term_id: termId,
                    CA_total: caTotal,
                    CA_percentage: caPercentage,
                    final_mark: finalMark,
                    grade: grade
                });
            });

            // Sort by final mark to calculate positions (highest first)
            results.sort((a, b) => b.final_mark - a.final_mark);
            
            // Assign positions
            results.forEach((result, index) => {
                result.subject_position = index + 1;
            });

            // Save results to database
            let completed = 0;
            results.forEach(result => {
                const insertQuery = `
                    INSERT OR REPLACE INTO results 
                    (student_id, subject_id, term_id, CA_total, CA_percentage, final_mark, grade, subject_position, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                `;

                db.run(insertQuery, [
                    result.student_id,
                    result.subject_id,
                    result.term_id,
                    result.CA_total,
                    result.CA_percentage,
                    result.final_mark,
                    result.grade,
                    result.subject_position
                ], (err) => {
                    if (err) {
                        console.error('Error saving result:', err);
                    }
                    
                    completed++;
                    if (completed === results.length) {
                        // Calculate overall results for the class
                        calculateOverallResults(gradeId, classId, termId).then(resolve).catch(reject);
                    }
                });
            });
        });
    });
};

// Calculate overall results for a class
const calculateOverallResults = (gradeId, classId, termId) => {
    return new Promise((resolve, reject) => {
        const db = database.getDatabase();
        
        // Get all results for students in this class and term
        const query = `
            SELECT 
                s.id as student_id,
                AVG(r.final_mark) as average_mark
            FROM students s
            LEFT JOIN results r ON s.id = r.student_id AND r.term_id = ?
            WHERE s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
            GROUP BY s.id
            HAVING average_mark > 0
            ORDER BY average_mark DESC
        `;

        db.all(query, [termId, gradeId, classId], (err, students) => {
            if (err) {
                return reject(err);
            }

            const overallResults = [];
            
            students.forEach((student, index) => {
                overallResults.push({
                    student_id: student.student_id,
                    term_id: termId,
                    average_mark: student.average_mark,
                    class_position: index + 1
                });
            });

            // Save overall results
            let completed = 0;
            overallResults.forEach(result => {
                const insertQuery = `
                    INSERT OR REPLACE INTO overall_results 
                    (student_id, term_id, average_mark, class_position, updated_at)
                    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
                `;

                db.run(insertQuery, [
                    result.student_id,
                    result.term_id,
                    result.average_mark,
                    result.class_position
                ], (err) => {
                    if (err) {
                        console.error('Error saving overall result:', err);
                    }
                    
                    completed++;
                    if (completed === overallResults.length) {
                        resolve();
                    }
                });
            });
        });
    });
};

// Get results for a specific student
router.get('/student/:studentId', authenticateToken, (req, res) => {
    const { termId } = req.query;
    const studentId = req.params.studentId;

    if (!termId) {
        return res.status(400).json({ error: 'Term ID is required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            r.*,
            sub.subject_name,
            t.term_name,
            s.first_name,
            s.last_name,
            s.student_id as student_number,
            g.grade_name,
            c.class_name
        FROM results r
        JOIN subjects sub ON r.subject_id = sub.id
        JOIN terms t ON r.term_id = t.id
        JOIN students s ON r.student_id = s.id
        JOIN grades g ON s.grade_id = g.id
        JOIN classes c ON s.class_id = c.id
        WHERE r.student_id = ? AND r.term_id = ?
        ORDER BY sub.subject_name
    `;

    db.all(query, [studentId, termId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }

        // Get overall results
        db.get(
            `SELECT or_.*, t.term_name
             FROM overall_results or_
             JOIN terms t ON or_.term_id = t.id
             WHERE or_.student_id = ? AND or_.term_id = ?`,
            [studentId, termId],
            (err, overallResult) => {
                if (err) {
                    return res.status(500).json({ error: 'Database error' });
                }

                // Get comments
                db.get(
                    `SELECT c.*, t.term_name
                     FROM comments c
                     JOIN terms t ON c.term_id = t.id
                     WHERE c.student_id = ? AND c.term_id = ?`,
                    [studentId, termId],
                    (err, comments) => {
                        if (err) {
                            return res.status(500).json({ error: 'Database error' });
                        }

                        res.json({
                            results,
                            overallResult,
                            comments
                        });
                    }
                );
            }
        );
    });
});

// Get class results for a subject
router.get('/class-subject', authenticateToken, (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.query;

    if (!gradeId || !classId || !subjectId || !termId) {
        return res.status(400).json({ error: 'All parameters are required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            r.*,
            s.first_name,
            s.last_name,
            s.student_id as student_number
        FROM results r
        JOIN students s ON r.student_id = s.id
        WHERE r.subject_id = ? AND r.term_id = ? AND s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
        ORDER BY r.subject_position
    `;

    db.all(query, [subjectId, termId, gradeId, classId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(results);
    });
});

// Get overall class results
router.get('/class-overall', authenticateToken, (req, res) => {
    const { gradeId, classId, termId } = req.query;

    if (!gradeId || !classId || !termId) {
        return res.status(400).json({ error: 'All parameters are required' });
    }

    const db = database.getDatabase();
    
    const query = `
        SELECT 
            or_.*,
            s.first_name,
            s.last_name,
            s.student_id as student_number
        FROM overall_results or_
        JOIN students s ON or_.student_id = s.id
        WHERE or_.term_id = ? AND s.grade_id = ? AND s.class_id = ? AND s.status = 'active'
        ORDER BY or_.class_position
    `;

    db.all(query, [termId, gradeId, classId], (err, results) => {
        if (err) {
            return res.status(500).json({ error: 'Database error' });
        }
        res.json(results);
    });
});

// Manually trigger calculation for a class (admin/headteacher only)
router.post('/calculate', authenticateToken, authorizeRole(['admin', 'headteacher']), (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.body;

    if (!gradeId || !classId || !subjectId || !termId) {
        return res.status(400).json({ error: 'All parameters are required' });
    }

    calculateResultsForClass(gradeId, classId, subjectId, termId)
        .then(() => {
            res.json({ message: 'Results calculated successfully' });
        })
        .catch(err => {
            console.error('Calculation error:', err);
            res.status(500).json({ error: 'Failed to calculate results' });
        });
});

// Save/update comments
router.put('/comments', authenticateToken, (req, res) => {
    const { studentId, termId, teacherComment, headteacherComment } = req.body;

    if (!studentId || !termId) {
        return res.status(400).json({ error: 'Student ID and Term ID are required' });
    }

    // Check permissions
    if (teacherComment && req.user.role !== 'teacher' && req.user.role !== 'admin' && req.user.role !== 'headteacher') {
        return res.status(403).json({ error: 'Only teachers can add teacher comments' });
    }

    if (headteacherComment && req.user.role !== 'headteacher' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Only headteachers can add headteacher comments' });
    }

    const db = database.getDatabase();
    
    // Get existing comments
    db.get(
        'SELECT * FROM comments WHERE student_id = ? AND term_id = ?',
        [studentId, termId],
        (err, existingComments) => {
            if (err) {
                return res.status(500).json({ error: 'Database error' });
            }

            let query, params;
            
            if (existingComments) {
                // Update existing comments
                const updates = [];
                params = [studentId, termId];
                
                if (teacherComment !== undefined) {
                    updates.push('teacher_comment = ?');
                    params.splice(-2, 0, teacherComment);
                }
                
                if (headteacherComment !== undefined) {
                    updates.push('headteacher_comment = ?');
                    params.splice(-2, 0, headteacherComment);
                }
                
                updates.push('updated_at = CURRENT_TIMESTAMP');
                
                query = `UPDATE comments SET ${updates.join(', ')} WHERE student_id = ? AND term_id = ?`;
            } else {
                // Insert new comments
                query = `
                    INSERT INTO comments (student_id, term_id, teacher_comment, headteacher_comment)
                    VALUES (?, ?, ?, ?)
                `;
                params = [studentId, termId, teacherComment || null, headteacherComment || null];
            }

            db.run(query, params, function(err) {
                if (err) {
                    return res.status(500).json({ error: 'Failed to save comments' });
                }

                res.json({ message: 'Comments saved successfully' });
            });
        }
    );
});

// Export the calculation function for use in other modules
module.exports = {
    router,
    calculateResultsForClass,
    calculateOverallResults
};
