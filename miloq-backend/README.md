# Miloq AI Backend

A NestJS backend application for AI-powered project management with file processing capabilities.

## Features

- **User Authentication**: JWT-based authentication with password hashing
- **Project Management**: Create, read, update, and delete projects
- **File Management**: Upload and manage files (style guides, translations, results)
- **AI Processing**: Integration with Claude and Google Gemini APIs
- **Background Jobs**: BullMQ integration for heavy processing tasks
- **Database**: PostgreSQL with Prisma ORM
- **File Storage**: Supabase integration for file storage

## Tech Stack

- **Framework**: NestJS
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: JWT with Passport
- **File Storage**: Supabase
- **Background Jobs**: BullMQ with Redis
- **Validation**: class-validator with ValidationPipe
- **Documentation**: Swagger/OpenAPI
- **Language**: TypeScript

## Prerequisites

- Node.js (v18 or higher)
- PostgreSQL database
- Redis (for BullMQ)
- Supabase account

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd miloq-ai-backend
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env
```

Edit `.env` file with your configuration:
```env
# Database
DATABASE_URL="postgresql://username:password@localhost:5432/miloq_ai_db"

# JWT
JWT_SECRET="your-super-secret-jwt-key-here"
JWT_EXPIRES_IN="7d"

# Supabase
SUPABASE_URL="your-supabase-project-url"
SUPABASE_ANON_KEY="your-supabase-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"

# AI APIs
CLAUDE_API_KEY="your-claude-api-key"
GOOGLE_GEMINI_API_KEY="your-google-gemini-api-key"

# Redis (for BullMQ)
REDIS_HOST="localhost"
REDIS_PORT=6379
```

4. Set up the database:
```bash
# Generate Prisma client
npm run prisma:generate

# Run database migrations
npm run prisma:migrate

# (Optional) Open Prisma Studio
npm run prisma:studio
```

5. Start the application:
```bash
# Development mode
npm run start:dev

# Production mode
npm run start:prod
```

## API Endpoints

### Authentication
- `POST /auth/signup` - User registration
- `POST /auth/login` - User login

### Projects
- `GET /projects` - Get all projects for authenticated user
- `POST /projects` - Create a new project
- `GET /projects/:id` - Get a specific project
- `PATCH /projects/:id` - Update a project
- `DELETE /projects/:id` - Delete a project

## API Documentation

Once the application is running, you can access the Swagger API documentation at:
```
http://localhost:3000/api
```

## Project Structure

```
src/
├── auth/                 # Authentication module
│   ├── dto/             # Data transfer objects
│   ├── strategies/      # Passport strategies
│   ├── auth.controller.ts
│   ├── auth.service.ts
│   └── auth.module.ts
├── projects/            # Projects module
│   ├── dto/            # Data transfer objects
│   ├── projects.controller.ts
│   ├── projects.service.ts
│   └── projects.module.ts
├── database/            # Database module
│   ├── database.module.ts
│   └── prisma.service.ts
├── common/              # Common utilities
│   ├── guards/          # Authentication guards
│   └── interfaces/      # Common interfaces
├── app.controller.ts
├── app.service.ts
├── app.module.ts
└── main.ts
```

## Database Schema

### User
- `id` (UUID, primary key)
- `name` (string)
- `email` (string, unique)
- `password` (string, hashed)
- `createdAt` (datetime)
- `updatedAt` (datetime)

### Project
- `id` (UUID, primary key)
- `userId` (UUID, foreign key to User.id)
- `title` (string)
- `description` (string, optional)
- `createdAt` (datetime)
- `updatedAt` (datetime)

### File
- `id` (UUID, primary key)
- `projectId` (UUID, foreign key to Project.id)
- `userId` (UUID, foreign key to User.id)
- `type` (enum: "styleGuide" | "translation" | "result")
- `fileUrl` (string, Supabase URL)
- `createdAt` (datetime)
- `updatedAt` (datetime)

## Development

### Available Scripts

- `npm run build` - Build the application
- `npm run start` - Start the application
- `npm run start:dev` - Start in development mode with hot reload
- `npm run start:debug` - Start in debug mode
- `npm run start:prod` - Start in production mode
- `npm run lint` - Run ESLint
- `npm run test` - Run tests
- `npm run test:e2e` - Run end-to-end tests

### Database Commands

- `npm run prisma:generate` - Generate Prisma client
- `npm run prisma:migrate` - Run database migrations
- `npm run prisma:studio` - Open Prisma Studio
- `npm run prisma:reset` - Reset database

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

This project is licensed under the MIT License.
