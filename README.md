# Zambian School Management System

A comprehensive Academic Performance Management System designed specifically for Zambian Government Secondary Schools, combining Continuous Assessment Management and Automatic Report Card Generation into one unified module.

## Features

### Core Modules
- **Student Management**: Add, edit, and manage student records
- **Subject Management**: Manage subjects and assign teachers
- **Continuous Assessment Management**: Enter marks for tests, assignments, quizzes, midterms, and final exams
- **Automatic Calculation Engine**: Automatically calculates grades and positions using Zambia-style weighting
- **Report Card Generation**: Generate printable PDF report cards
- **Dashboard**: Analytics and performance insights

### User Roles
- **Admin**: Full system access
- **Teacher**: Enter marks and view reports
- **Headteacher**: View all reports and analytics
- **Accounts**: View reports only

### Academic Features
- Support for Grade 8-12
- Multiple classes per grade
- Term-based assessment (Term 1, 2, 3)
- Zambia-specific grading scale (A-F)
- Automatic position calculation
- Continuous Assessment tracking

## Technology Stack

### Backend
- **Node.js** with Express.js
- **SQLite** database
- **JWT** authentication
- **Puppeteer** for PDF generation
- **bcryptjs** for password hashing

### Frontend
- **React.js** with TypeScript
- **React Router** for navigation
- **Axios** for API calls
- **Custom CSS** (no external UI framework)

## Installation

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn

### Setup Instructions

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd "SECONDARY SCHOOL MANAGER"
   ```

2. **Install backend dependencies**
   ```bash
   cd backend
   npm install
   ```

3. **Install frontend dependencies**
   ```bash
   cd ../client
   npm install
   ```

4. **Environment Configuration**
   
   Create a `.env` file in the backend directory:
   ```
   PORT=5000
   NODE_ENV=development
   JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
   CLIENT_URL=http://localhost:3000
   ```

5. **Start the application**
   
   **Option 1: Start both servers concurrently**
   ```bash
   cd ..
   npm run dev
   ```
   
   **Option 2: Start servers separately**
   
   Backend:
   ```bash
   cd backend
   npm start
   ```
   
   Frontend:
   ```bash
   cd client
   npm start
   ```

## Usage

### Default Login Credentials
- **Username**: admin
- **Password**: admin123
- **Role**: Administrator

### Getting Started

1. **Login** with default credentials
2. **Add Grades and Classes** (Admin only)
3. **Add Subjects** and assign teachers (Admin only)
4. **Register Students** (Admin only)
5. **Enter Marks** (Teachers)
6. **Generate Reports** (Admin/Headteacher)

## System Workflow

### For Administrators
1. Create academic structure (grades, classes, subjects)
2. Register students and assign them to classes
3. Create teacher accounts and assign subjects
4. Monitor system usage through the dashboard
5. Generate reports as needed

### For Teachers
1. View assigned subjects and classes
2. Enter continuous assessment marks
3. System automatically calculates grades and positions
4. View student performance

### For Headteachers
1. Monitor overall school performance
2. View class and subject analytics
3. Generate comprehensive reports
4. Review student progress

## Database Schema

The system uses SQLite with the following main tables:
- `users` - Authentication and role management
- `students` - Student records and enrollment
- `grades` - Academic grades (8-12)
- `classes` - Class sections
- `subjects` - Subject management
- `terms` - Academic terms
- `marks` - Continuous assessment entries
- `results` - Calculated results and grades
- `overall_results` - Class positions and averages
- `comments` - Report card comments

## Grading System

The system uses the Zambian grading scale:
- **80-100**: A (Excellent)
- **70-79**: B (Very Good)
- **60-69**: C (Good)
- **50-59**: D (Satisfactory)
- **40-49**: E (Poor)
- **0-39**: F (Very Poor)

### Calculation Formula
```
Final Mark = (CA_Total × 40%) + (Final_Exam × 60%)
```

Where CA_Total = Test + Assignment + Quiz + Midterm scores

## Report Generation

### Student Report Cards
- Individual student performance for selected term
- All subjects with CA totals, exam scores, final marks
- Automatic grade assignment and position calculation
- Teacher and headteacher comments
- Professional PDF format suitable for printing

### Class Reports
- Complete class rankings and performance
- Subject-specific or overall class reports
- Statistical analysis and grade distribution
- Export to PDF format

## Security Features

- JWT-based authentication
- Role-based access control
- Password encryption with bcrypt
- Input validation and sanitization
- Rate limiting on API endpoints
- SQL injection prevention

## Offline Capability

The system is designed to work offline on a local school network:
- All data stored locally in SQLite database
- No internet connection required for core functionality
- PDF reports generated locally
- Suitable for schools with limited connectivity

## Development

### Project Structure
```
SECONDARY SCHOOL MANAGER/
├── backend/
│   ├── routes/          # API endpoints
│   ├── middleware/       # Authentication middleware
│   ├── utils/          # Utility functions
│   ├── database.js      # Database setup and schema
│   └── server.js       # Main server file
├── client/
│   ├── src/
│   │   ├── components/  # React components
│   │   ├── pages/       # Page components
│   │   ├── context/     # React context
│   │   └── services/    # API services
│   └── public/
└── README.md
```

### API Endpoints

#### Authentication
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user
- `PUT /api/auth/change-password` - Change password

#### Students
- `GET /api/students` - Get all students
- `POST /api/students` - Create student
- `PUT /api/students/:id` - Update student
- `DELETE /api/students/:id` - Delete student

#### Subjects
- `GET /api/subjects` - Get subjects
- `POST /api/subjects` - Create subject
- `PUT /api/subjects/:id` - Update subject

#### Marks
- `GET /api/marks/class-marks` - Get class marks
- `POST /api/marks/save-marks` - Save marks
- `GET /api/marks/terms` - Get terms

#### Results
- `GET /api/results/student/:id` - Get student results
- `POST /api/results/calculate` - Calculate results

#### Reports
- `POST /api/reports/report-card/:id` - Generate report card
- `POST /api/reports/class-report` - Generate class report

## Troubleshooting

### Common Issues

1. **Database Connection Error**
   - Ensure backend dependencies are installed
   - Check if backend server is running on port 5000

2. **Authentication Issues**
   - Verify JWT_SECRET in .env file
   - Clear browser localStorage and try again

3. **PDF Generation Issues**
   - Ensure Puppeteer is installed correctly
   - Check if reports directory has write permissions

4. **Port Conflicts**
   - Change PORT in backend .env file
   - Update CLIENT_URL accordingly

### Logs
- Backend logs: Check terminal where server is running
- Frontend logs: Check browser developer console
- Database issues: Check backend/database.js

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License.

## Support

For technical support or questions:
- Check the troubleshooting section
- Review the API documentation
- Contact the development team

---

**Note**: This system is specifically designed for Zambian secondary schools and follows the Zambian Ministry of Education guidelines for academic assessment and reporting.
