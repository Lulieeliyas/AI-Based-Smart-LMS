# AI-Based Smart Library Management & Recommendation System

An intelligent library management system developed using **ReactJS** for the frontend, **Django REST Framework** for the backend, **MySQL** for relational database management, and **Machine Learning** techniques for personalized book recommendations.

The system provides library users and administrators with an integrated platform for managing books, borrowing and returning processes, digital resources, and intelligent recommendations.

## 🚀 Key Features

- **Smart Book Recommendation:** Provides personalized book suggestions using machine learning and recommendation techniques.
- **Library Management:** Supports book catalog management, inventory tracking, and borrowing and return operations.
- **Role-Based Access Control:** Provides different permissions and dashboards for students, academic staff, librarians, administrators, and other authorized roles.
- **Borrowing Management:** Supports borrowing requests, approvals, returns, overdue tracking, and fine management.
- **Digital Resource Management:** Supports access to digital learning resources.
- **Modern User Interface:** Provides a responsive frontend developed with ReactJS.
- **RESTful API:** Uses Django REST Framework to handle application data and backend operations.
- **Database Management:** Uses MySQL for persistent storage of application data.

## 🛠️ Architecture and Technology Stack

| Layer | Technology |
|---|---|
| Frontend | ReactJS, HTML5, CSS3, JavaScript |
| Frontend Build Tool | Vite |
| Backend | Python, Django, Django REST Framework |
| Database | MySQL |
| AI/ML | Python, Scikit-learn, Pandas |
| Authentication | Django REST Framework and JWT |
| Version Control | Git and GitHub |

## 💻 Installation and Setup

### Prerequisites

Install the following software before running the project:

- Python 3.12 or a compatible supported version
- Node.js 20.19.5 or newer compatible with Vite 8
- npm
- MySQL Server
- Git

### 1. Clone the Repository

Open a terminal and run:

```bash
git clone https://github.com/Lulieeliyas/AI-Based-Smart-LMS.git
```

Navigate into the project directory:

```bash
cd AI-Based-Smart-LMS
```

### 2. Backend Setup

Navigate to the backend directory:

```bash
cd backend
```

Create a Python virtual environment:

```bash
python3 -m venv venv
```

Activate the virtual environment on Linux:

```bash
source venv/bin/activate
```

Install the backend dependencies:

```bash
pip install -r requirements.txt
```

Configure the database and environment variables according to the project's Django settings. Make sure MySQL Server is running and the required database and database user have been configured.

If the project provides an environment example file, copy it and update the values:

```bash
cp .env.example .env
```

If `.env.example` is not included in the repository, create the required `.env` file using the environment variables expected by the backend settings.

Apply database migrations:

```bash
python3 manage.py migrate
```

Start the Django development server:

```bash
python3 manage.py runserver 8010
```

The backend API will be available at:

```text
http://localhost:8010/api
```

### 3. Frontend Setup

Open another terminal window and navigate to the frontend directory:

```bash
cd AI-Based-Smart-LMS/frontend
```

Install frontend dependencies:

```bash
npm install
```

Start the Vite development server:

```bash
npm run dev
```

Open the local frontend address displayed in the terminal, usually:

```text
http://localhost:5173
```

### 4. Running the Application

To use the application locally:

1. Start the MySQL database server.
2. Activate the backend virtual environment.
3. Run the Django backend on port `8010`.
4. Start the React frontend using Vite.
5. Open the frontend address in your web browser.

Keep both the backend and frontend development servers running while using the application.

## 📂 Project Structure

The main project structure is organized as follows:

```text
AI-Based-Smart-LMS/
│
├── backend/
│   ├── apps/
│   │   ├── books/
│   │   ├── borrowing/
│   │   ├── users/
│   │   └── ...
│   │
│   ├── library_backend/
│   │   ├── settings.py
│   │   ├── urls.py
│   │   └── ...
│   │
│   ├── manage.py
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── ...
│
├── .gitignore
└── README.md
```

*Note: The structure above shows the main application directories. Individual application files and additional directories may vary.*

## 🧪 Testing and Quality Assurance

The project uses software quality assurance practices to assess backend functionality, code quality, and frontend build reliability.

The quality assurance activities include:

- Backend automated testing using Django's testing framework.
- Static security analysis using Bandit.
- Python code-quality analysis using Flake8.
- Code complexity and maintainability analysis using Radon.
- Frontend code analysis using Oxlint.
- Production build verification using Vite.

The recorded test and analysis results are documented in the project's Software Quality Assurance report.

## 🤝 Contributing

Contributions and improvements are welcome.

1. Fork the repository.
2. Create a feature branch:

   ```bash
   git checkout -b feature/SmartFeature
   ```

3. Make your changes.
4. Commit your changes:

   ```bash
   git add .
   git commit -m "Add a new feature"
   ```

5. Push the branch:

   ```bash
   git push origin feature/SmartFeature
   ```

6. Open a Pull Request for review.

## 👥 Project Team

This project was developed collaboratively by a group of Software Engineering students at Mekdela Amba University.

## 📄 License

Add the appropriate license information if the project is distributed under an open-source license.
