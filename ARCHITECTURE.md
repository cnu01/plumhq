# System Architecture

## Overview
The OPD Claim Adjudication Tool is a full-stack application that automates insurance claim processing using AI-powered document analysis and rule-based validation.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                              FRONTEND (React + TypeScript)               │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐ │
│  │ Claim Submit │  │   Dashboard  │  │ Claim Detail │  │   Admin     │ │
│  │     Page     │  │     Page     │  │     Page     │  │    Panel    │ │
│  └──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘ │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │                        State Management (React Context)              │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │                        API Service Layer                             │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│                                                                           │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │
                                 │ HTTPS/REST API
                                 │
┌────────────────────────────────▼────────────────────────────────────────┐
│                        BACKEND (Node.js + Express)                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │                           REST API Routes                            │ │
│  │  • /api/claims    • /api/members    • /api/policies                 │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │                          Middleware Layer                            │ │
│  │   • Authentication  • File Upload (Multer)  • Error Handling         │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│                                                                           │
│  ┌───────────────────────────────────────────────────────────────────┐   │
│  │                        Service Layer                               │   │
│  │                                                                     │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌─────────────────────────┐ │   │
│  │  │Claim Service │  │  AI Service  │  │   Storage Service       │ │   │
│  │  │              │  │              │  │   (Supabase)            │ │   │
│  │  │• Process     │  │• Extract     │  │                         │ │   │
│  │  │• Validate    │  │  Data        │  │• Upload Documents       │ │   │
│  │  │• Adjudicate  │  │• Fraud Check │  │• Generate URLs          │ │   │
│  │  └──────────────┘  └──────────────┘  └─────────────────────────┘ │   │
│  │                                                                     │   │
│  │  ┌──────────────┐  ┌──────────────┐                              │   │
│  │  │ OCR Service  │  │Rules Engine  │                              │   │
│  │  │ (OpenAI      │  │              │                              │   │
│  │  │  Vision)     │  │• Validate    │                              │   │
│  │  │              │  │  Fields      │                              │   │
│  │  │• Extract     │  │• Check       │                              │   │
│  │  │  Text        │  │  Limits      │                              │   │
│  │  │• PDF/Image   │  │• Apply Rules │                              │   │
│  │  └──────────────┘  └──────────────┘                              │   │
│  └───────────────────────────────────────────────────────────────────┘   │
│                                                                           │
│  ┌─────────────────────────────────────────────────────────────────────┐ │
│  │                        Data Models (Mongoose)                        │ │
│  │        • Member Model  • Policy Model  • Claim Model                 │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│                                                                           │
└────────────┬──────────────────────────┬──────────────────┬──────────────┘
             │                          │                  │
             │                          │                  │
┌────────────▼────────────┐  ┌──────────▼────────┐  ┌─────▼─────────────┐
│   MongoDB Atlas         │  │  OpenAI API       │  │  Supabase         │
│   (Database)            │  │  (LangChain)      │  │  (File Storage)   │
│                         │  │                   │  │                   │
│ • Members Collection    │  │ • Vision OCR      │  │ • Document Bucket │
│ • Policies Collection   │  │ • GPT-4o Model    │  │ • Public URLs     │
│ • Claims Collection     │  │ • LangSmith Trace │  │                   │
└─────────────────────────┘  └───────────────────┘  └───────────────────┘
```

## Component Breakdown

### Frontend Layer
**Technology**: React 18 + TypeScript + Tailwind CSS + Vite

**Key Pages**:
- **Claim Submission**: Upload medical documents, enter member ID
- **Dashboard**: View all claims with filters (status, decision)
- **Claim Details**: Full claim information with document preview
- **Admin Panel**: Manage members, policies, manual review

**State Management**: React Context API for global state
**Routing**: React Router v6
**HTTP Client**: Axios with interceptors

### Backend Layer
**Technology**: Node.js + Express.js

**API Routes**:
- `POST /api/claims/submit` - Submit new claim
- `GET /api/claims` - List all claims
- `GET /api/claims/:id` - Get claim details
- `POST /api/claims/:id/review` - Manual review decision
- `GET /api/members/:id` - Get member info
- `GET /api/policies` - List policies

**Services**:
1. **Claim Service**: Orchestrates entire claim processing workflow
2. **OCR Service**: Extracts text from images/PDFs using OpenAI Vision API
3. **AI Service**: Uses LLM to extract structured data and detect fraud
4. **Rules Engine**: Validates claims against policy rules
5. **Storage Service**: Manages document uploads to Supabase

### Data Layer

**MongoDB Collections**:
- **Members**: Patient/employee information, policy association
- **Policies**: Coverage limits, waiting periods, exclusions
- **Claims**: Submitted claims with extracted data and decisions

**Supabase Storage**: 
- Medical document files (bills, prescriptions, reports)
- Public URLs for frontend access

### AI/LLM Integration

**OCR Engine**: OpenAI Vision API (GPT-4o) via LangChain
- Extracts text from images and PDFs
- Handles low-quality scans with preprocessing
- 95%+ confidence threshold

**Data Extraction**: GPT-4o with structured JSON output
- Patient name, age, treatment date
- Doctor details, diagnosis, medicines
- Bill amounts, itemization

**Fraud Detection**: Pattern analysis
- Duplicate claims checking
- Unusual claim amounts
- Suspicious diagnosis patterns

**Tracing**: LangSmith for monitoring AI performance

## Data Flow

1. **User uploads document** → Frontend sends file to backend
2. **Backend receives file** → Stores in Supabase, returns URL
3. **OCR Processing** → OpenAI Vision extracts text from document
4. **AI Extraction** → LLM parses text into structured fields
5. **Rules Validation** → Engine checks policy limits, exclusions, requirements
6. **Fraud Analysis** → Compares with member history
7. **Decision** → APPROVED / REJECTED / PARTIAL / MANUAL_REVIEW
8. **Storage** → Save claim to MongoDB
9. **Response** → Return decision to frontend

## Security

- Environment variables for API keys
- File upload validation (type, size limits)
- MongoDB connection encryption
- Supabase RLS (Row Level Security)
- CORS configuration for frontend domain

## Performance Optimizations

- Parallel processing (upload + OCR simultaneously)
- Single comprehensive AI call (extraction + fraud)
- Image preprocessing (resize to 1600px)
- PDF optimization (150 DPI)
- Non-blocking YTD updates
- **Average processing time**: ~4-5 seconds per claim

## Deployment

**Frontend**: Vercel (React app)
**Backend**: Railway / Render (Node.js API)
**Database**: MongoDB Atlas (cloud)
**Storage**: Supabase (cloud)
**AI**: OpenAI API

## Scalability Considerations

- Stateless backend design
- Database indexing on frequently queried fields
- Document storage in CDN-backed object storage
- Async processing for non-critical tasks
- Rate limiting on API endpoints
- LangSmith monitoring for AI quality tracking
