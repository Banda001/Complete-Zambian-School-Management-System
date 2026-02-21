const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');
const database = require('../database');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

const router = express.Router();

// Generate report card for a student
router.post('/report-card/:studentId', authenticateToken, async (req, res) => {
    const { termId } = req.body;
    const studentId = req.params.studentId;

    if (!termId) {
        return res.status(400).json({ error: 'Term ID is required' });
    }

    try {
        const db = database.getDatabase();
        
        // Get student information
        const studentQuery = `
            SELECT 
                s.*,
                g.grade_name,
                c.class_name,
                t.term_name,
                t.academic_year
            FROM students s
            JOIN grades g ON s.grade_id = g.id
            JOIN classes c ON s.class_id = c.id
            JOIN terms t ON t.id = ?
            WHERE s.id = ?
        `;

        const student = await new Promise((resolve, reject) => {
            db.get(studentQuery, [termId, studentId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        if (!student) {
            return res.status(404).json({ error: 'Student not found' });
        }

        // Get results
        const resultsQuery = `
            SELECT 
                r.*,
                sub.subject_name
            FROM results r
            JOIN subjects sub ON r.subject_id = sub.id
            WHERE r.student_id = ? AND r.term_id = ?
            ORDER BY sub.subject_name
        `;

        const results = await new Promise((resolve, reject) => {
            db.all(resultsQuery, [studentId, termId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });

        // Get overall results
        const overallQuery = `
            SELECT * FROM overall_results 
            WHERE student_id = ? AND term_id = ?
        `;

        const overallResult = await new Promise((resolve, reject) => {
            db.get(overallQuery, [studentId, termId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        // Get comments
        const commentsQuery = `
            SELECT * FROM comments 
            WHERE student_id = ? AND term_id = ?
        `;

        const comments = await new Promise((resolve, reject) => {
            db.get(commentsQuery, [studentId, termId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        // Generate HTML for report card
        const html = generateReportCardHTML(student, results, overallResult, comments);
        
        // Generate PDF
        const browser = await puppeteer.launch({ headless: true });
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle0' });
        
        const reportsDir = path.join(__dirname, '../reports');
        if (!fs.existsSync(reportsDir)) {
            fs.mkdirSync(reportsDir, { recursive: true });
        }

        const filename = `report_card_${student.student_id}_${termId}_${Date.now()}.pdf`;
        const filePath = path.join(reportsDir, filename);
        
        await page.pdf({
            path: filePath,
            format: 'A4',
            printBackground: true,
            margin: {
                top: '20mm',
                right: '15mm',
                bottom: '20mm',
                left: '15mm'
            }
        });

        await browser.close();

        res.json({
            message: 'Report card generated successfully',
            filename,
            downloadUrl: `/reports/${filename}`
        });

    } catch (error) {
        console.error('Error generating report card:', error);
        res.status(500).json({ error: 'Failed to generate report card' });
    }
});

// Generate class report
router.post('/class-report', authenticateToken, authorizeRole(['admin', 'headteacher']), async (req, res) => {
    const { gradeId, classId, subjectId, termId } = req.body;

    if (!gradeId || !classId || !termId) {
        return res.status(400).json({ error: 'Grade, class, and term are required' });
    }

    try {
        const db = database.getDatabase();
        
        // Get class information
        const classQuery = `
            SELECT 
                c.class_name,
                g.grade_name,
                t.term_name,
                t.academic_year,
                sub.subject_name
            FROM classes c
            JOIN grades g ON c.grade_id = g.id
            JOIN terms t ON t.id = ?
            LEFT JOIN subjects sub ON sub.id = ?
            WHERE c.id = ? AND c.grade_id = ?
        `;

        const classInfo = await new Promise((resolve, reject) => {
            db.get(classQuery, [termId, subjectId, classId, gradeId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        // Get results for the class
        let resultsQuery;
        if (subjectId) {
            // Subject-specific report
            resultsQuery = `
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
        } else {
            // Overall class report
            resultsQuery = `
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
        }

        const params = subjectId ? [subjectId, termId, gradeId, classId] : [termId, gradeId, classId];
        const results = await new Promise((resolve, reject) => {
            db.all(resultsQuery, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });

        // Generate HTML for class report
        const html = generateClassReportHTML(classInfo, results, !!subjectId);
        
        // Generate PDF
        const browser = await puppeteer.launch({ headless: true });
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle0' });
        
        const reportsDir = path.join(__dirname, '../reports');
        if (!fs.existsSync(reportsDir)) {
            fs.mkdirSync(reportsDir, { recursive: true });
        }

        const filename = `class_report_${classInfo.class_name}_${termId}_${Date.now()}.pdf`;
        const filePath = path.join(reportsDir, filename);
        
        await page.pdf({
            path: filePath,
            format: 'A4',
            printBackground: true,
            margin: {
                top: '20mm',
                right: '15mm',
                bottom: '20mm',
                left: '15mm'
            }
        });

        await browser.close();

        res.json({
            message: 'Class report generated successfully',
            filename,
            downloadUrl: `/reports/${filename}`
        });

    } catch (error) {
        console.error('Error generating class report:', error);
        res.status(500).json({ error: 'Failed to generate class report' });
    }
});

// Generate HTML for report card
function generateReportCardHTML(student, results, overallResult, comments) {
    const currentDate = new Date().toLocaleDateString();
    
    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <title>Report Card - ${student.first_name} ${student.last_name}</title>
        <style>
            body { 
                font-family: Arial, sans-serif; 
                margin: 0; 
                padding: 20px; 
                background: #fff;
            }
            .header { 
                text-align: center; 
                margin-bottom: 30px; 
                border-bottom: 3px solid #2c3e50;
                padding-bottom: 20px;
            }
            .school-name { 
                font-size: 24px; 
                font-weight: bold; 
                color: #2c3e50;
                margin-bottom: 10px;
            }
            .report-title { 
                font-size: 20px; 
                font-weight: bold; 
                margin: 15px 0;
                color: #34495e;
            }
            .student-info { 
                margin-bottom: 25px; 
                background: #f8f9fa;
                padding: 15px;
                border-radius: 5px;
            }
            .info-row { 
                display: flex; 
                justify-content: space-between; 
                margin: 8px 0;
            }
            .info-label { 
                font-weight: bold; 
                color: #2c3e50;
            }
            table { 
                width: 100%; 
                border-collapse: collapse; 
                margin: 20px 0;
                background: white;
            }
            th, td { 
                border: 1px solid #ddd; 
                padding: 10px; 
                text-align: left; 
            }
            th { 
                background-color: #3498db; 
                color: white; 
                font-weight: bold;
            }
            tr:nth-child(even) { 
                background-color: #f2f2f2; 
            }
            .summary { 
                margin-top: 30px; 
                background: #ecf0f1;
                padding: 20px;
                border-radius: 5px;
            }
            .summary-item { 
                margin: 10px 0; 
                font-size: 16px;
            }
            .comments { 
                margin-top: 20px; 
                background: #fff;
                padding: 15px;
                border: 1px solid #ddd;
                border-radius: 5px;
            }
            .comment-section { 
                margin: 15px 0; 
            }
            .comment-label { 
                font-weight: bold; 
                color: #2c3e50;
                margin-bottom: 5px;
            }
            .signature-area { 
                margin-top: 40px; 
                display: flex; 
                justify-content: space-between;
            }
            .signature { 
                text-align: center; 
                width: 45%;
            }
            .signature-line { 
                border-bottom: 1px solid #000; 
                margin: 30px 0 5px 0;
            }
            .grade-A { color: #27ae60; font-weight: bold; }
            .grade-B { color: #f39c12; font-weight: bold; }
            .grade-C { color: #3498db; font-weight: bold; }
            .grade-D { color: #e67e22; font-weight: bold; }
            .grade-E { color: #e74c3c; font-weight: bold; }
            .grade-F { color: #c0392b; font-weight: bold; }
        </style>
    </head>
    <body>
        <div class="header">
            <div class="school-name">ZAMBIAN SECONDARY SCHOOL</div>
            <div>ACADEMIC REPORT CARD</div>
        </div>

        <div class="student-info">
            <div class="info-row">
                <span><span class="info-label">Student Name:</span> ${student.first_name} ${student.last_name}</span>
                <span><span class="info-label">Student ID:</span> ${student.student_id}</span>
            </div>
            <div class="info-row">
                <span><span class="info-label">Grade:</span> ${student.grade_name}</span>
                <span><span class="info-label">Class:</span> ${student.class_name}</span>
            </div>
            <div class="info-row">
                <span><span class="info-label">Term:</span> ${student.term_name}</span>
                <span><span class="info-label">Academic Year:</span> ${student.academic_year}</span>
            </div>
            <div class="info-row">
                <span><span class="info-label">Date Generated:</span> ${currentDate}</span>
            </div>
        </div>

        <table>
            <thead>
                <tr>
                    <th>Subject</th>
                    <th>CA Total</th>
                    <th>CA %</th>
                    <th>Exam Score</th>
                    <th>Final Mark</th>
                    <th>Grade</th>
                    <th>Position</th>
                </tr>
            </thead>
            <tbody>
                ${results.map(result => `
                    <tr>
                        <td>${result.subject_name}</td>
                        <td>${result.CA_total}</td>
                        <td>${result.CA_percentage.toFixed(1)}%</td>
                        <td>${result.final_exam_score || 'N/A'}</td>
                        <td>${result.final_mark.toFixed(1)}</td>
                        <td class="grade-${result.grade}">${result.grade}</td>
                        <td>${result.subject_position}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <div class="summary">
            <h3>Summary</h3>
            <div class="summary-item">
                <strong>Average Mark:</strong> ${overallResult ? overallResult.average_mark.toFixed(1) : 'N/A'}
            </div>
            <div class="summary-item">
                <strong>Overall Class Position:</strong> ${overallResult ? overallResult.class_position : 'N/A'}
            </div>
        </div>

        <div class="comments">
            <div class="comment-section">
                <div class="comment-label">Teacher's Comment:</div>
                <div>${comments ? comments.teacher_comment || 'No comment provided' : 'No comment provided'}</div>
            </div>
            <div class="comment-section">
                <div class="comment-label">Headteacher's Comment:</div>
                <div>${comments ? comments.headteacher_comment || 'No comment provided' : 'No comment provided'}</div>
            </div>
        </div>

        <div class="signature-area">
            <div class="signature">
                <div class="signature-line"></div>
                <div>Class Teacher's Signature</div>
            </div>
            <div class="signature">
                <div class="signature-line"></div>
                <div>Headteacher's Signature</div>
            </div>
        </div>
    </body>
    </html>
    `;
}

// Generate HTML for class report
function generateClassReportHTML(classInfo, results, isSubjectSpecific) {
    const currentDate = new Date().toLocaleDateString();
    
    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <title>Class Report - ${classInfo.class_name}</title>
        <style>
            body { 
                font-family: Arial, sans-serif; 
                margin: 0; 
                padding: 20px; 
                background: #fff;
            }
            .header { 
                text-align: center; 
                margin-bottom: 30px; 
                border-bottom: 3px solid #2c3e50;
                padding-bottom: 20px;
            }
            .school-name { 
                font-size: 24px; 
                font-weight: bold; 
                color: #2c3e50;
                margin-bottom: 10px;
            }
            .report-title { 
                font-size: 20px; 
                font-weight: bold; 
                margin: 15px 0;
                color: #34495e;
            }
            .class-info { 
                margin-bottom: 25px; 
                background: #f8f9fa;
                padding: 15px;
                border-radius: 5px;
            }
            .info-row { 
                display: flex; 
                justify-content: space-between; 
                margin: 8px 0;
            }
            .info-label { 
                font-weight: bold; 
                color: #2c3e50;
            }
            table { 
                width: 100%; 
                border-collapse: collapse; 
                margin: 20px 0;
                background: white;
            }
            th, td { 
                border: 1px solid #ddd; 
                padding: 10px; 
                text-align: left; 
            }
            th { 
                background-color: #3498db; 
                color: white; 
                font-weight: bold;
            }
            tr:nth-child(even) { 
                background-color: #f2f2f2; 
            }
            .summary { 
                margin-top: 30px; 
                background: #ecf0f1;
                padding: 20px;
                border-radius: 5px;
            }
            .grade-A { color: #27ae60; font-weight: bold; }
            .grade-B { color: #f39c12; font-weight: bold; }
            .grade-C { color: #3498db; font-weight: bold; }
            .grade-D { color: #e67e22; font-weight: bold; }
            .grade-E { color: #e74c3c; font-weight: bold; }
            .grade-F { color: #c0392b; font-weight: bold; }
        </style>
    </head>
    <body>
        <div class="header">
            <div class="school-name">ZAMBIAN SECONDARY SCHOOL</div>
            <div>CLASS PERFORMANCE REPORT</div>
        </div>

        <div class="class-info">
            <div class="info-row">
                <span><span class="info-label">Grade:</span> ${classInfo.grade_name}</span>
                <span><span class="info-label">Class:</span> ${classInfo.class_name}</span>
            </div>
            ${classInfo.subject_name ? `
            <div class="info-row">
                <span><span class="info-label">Subject:</span> ${classInfo.subject_name}</span>
            </div>
            ` : ''}
            <div class="info-row">
                <span><span class="info-label">Term:</span> ${classInfo.term_name}</span>
                <span><span class="info-label">Academic Year:</span> ${classInfo.academic_year}</span>
            </div>
            <div class="info-row">
                <span><span class="info-label">Date Generated:</span> ${currentDate}</span>
                <span><span class="info-label">Total Students:</span> ${results.length}</span>
            </div>
        </div>

        <table>
            <thead>
                <tr>
                    <th>Position</th>
                    <th>Student ID</th>
                    <th>Student Name</th>
                    ${isSubjectSpecific ? `
                    <th>CA Total</th>
                    <th>CA %</th>
                    <th>Exam Score</th>
                    <th>Final Mark</th>
                    <th>Grade</th>
                    ` : `
                    <th>Average Mark</th>
                    `}
                    <th>Class Position</th>
                </tr>
            </thead>
            <tbody>
                ${results.map((result, index) => `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${result.student_number}</td>
                        <td>${result.first_name} ${result.last_name}</td>
                        ${isSubjectSpecific ? `
                        <td>${result.CA_total}</td>
                        <td>${result.CA_percentage.toFixed(1)}%</td>
                        <td>${result.final_exam_score || 'N/A'}</td>
                        <td>${result.final_mark.toFixed(1)}</td>
                        <td class="grade-${result.grade}">${result.grade}</td>
                        ` : `
                        <td>${result.average_mark.toFixed(1)}</td>
                        `}
                        <td>${result.subject_position || result.class_position}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <div class="summary">
            <h3>Class Statistics</h3>
            <div class="summary-item">
                <strong>Highest Mark:</strong> ${Math.max(...results.map(r => isSubjectSpecific ? r.final_mark : r.average_mark)).toFixed(1)}
            </div>
            <div class="summary-item">
                <strong>Lowest Mark:</strong> ${Math.min(...results.map(r => isSubjectSpecific ? r.final_mark : r.average_mark)).toFixed(1)}
            </div>
            <div class="summary-item">
                <strong>Class Average:</strong> ${(results.reduce((sum, r) => sum + (isSubjectSpecific ? r.final_mark : r.average_mark), 0) / results.length).toFixed(1)}
            </div>
        </div>
    </body>
    </html>
    `;
}

module.exports = router;
