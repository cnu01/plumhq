import { ChatOpenAI } from '@langchain/openai';
import dotenv from 'dotenv';

// Ensure environment variables are loaded
dotenv.config();

// Initialize OpenAI with LangChain
export const initializeLLM = () => {
  const apiKey = process.env.OPENAI_API_KEY;
  
  if (!apiKey) {
    console.error('❌ OpenAI API key missing');
    throw new Error('Missing OpenAI API key. Please check your .env file.');
  }

  const model = new ChatOpenAI({
    modelName: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    temperature: 0.1, // Low temperature for consistent extraction
    openAIApiKey: apiKey,
    maxTokens: 2000,
  });

  return model;
};

// LangSmith configuration
export const langsmithConfig = {
  enabled: process.env.LANGSMITH_TRACING === 'true',
  apiKey: process.env.LANGSMITH_API_KEY,
  project: process.env.LANGSMITH_PROJECT || 'plum-opd-claims',
};

// Set LangSmith env vars if enabled
if (langsmithConfig.enabled && langsmithConfig.apiKey) {
  process.env.LANGCHAIN_TRACING_V2 = 'true';
  process.env.LANGCHAIN_API_KEY = langsmithConfig.apiKey;
  process.env.LANGCHAIN_PROJECT = langsmithConfig.project;
}
