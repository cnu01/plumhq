# Assumptions and Notes for Plum Insurance Claim Adjudication MVP

## No auth system implemented — I seeded the database user directly for demo.

## Adjudication order: Eligibility → Document Validation → Coverage → Limits → Medical Necessity → Fraud

## I lowered confidence/decision thresholds because OCR is failing badly in many documents.

## I did not implement data encryption for this MVP.

## External APIs (OCR, LLM) are called with API keys. I haven’t built rate-limit handling or retry/backoff — assume low-volume demo usage.

## Request path is synchronous: OCR + AI + rules run inline. Heavy work can be moved to background workers (RabbitMQ) later — not implemented in MVP.

## If overall confidence is low, claim is routed to MANUAL_REVIEW.

## Decision engine is rule-based — I implemented the adjudication rules and handled all rule logic.I tried to learn the system as much as possible while building the MVP.

## Network hospitals: I applied 20% discount based on the policy JSON assumption.



# My Approch 

# first i started building backend server using node.js and express.js framework. first my throught process was user -> upload document (image/pdf) -> server process the document using OCR -> extract text from document -> use LLM to extract relevant fields from text -> apply rules to adjudicate claim -> store result in database -> return response to user.       

# first i started creating folder layout for backend server with routes, controllers, services, models, config and middlewares. then i have created upload route to handle file upload using multer middleware with file type and size validation. then i have created ocr service to process the uploaded document using OCR.                  

# after that i have created models/schems using mongoose for multiple collections like users, claims, policies etc. then i have created ai service to interact with Openai API to extract relevant fields from the text extracted by OCR. then i have created rules service to apply the adjudication rules on the extracted fields to approve/reject the claim. then i have created claim controller to handle the claim processing logic and interact with services and models. finally i have created logger middleware to log the requests and responses.

# i have used co-poilt with diff provders like Openai, Anthropic Claude for creating this application and strctured response from langchain function calling. i have created prompt templates for extracting relevant fields from the document text. then i have created decision engine in rules service to apply the adjudication rules based on the policy terms. finally i have tested the entire flow, tested with multiple documents and edge cases.But Accuracy of OCR is the main bottleneck in this application.

# But i have tested mutiple OCR services like tesseract.js, PaddleOCR → Best open-source Easyocr created small micro service from python fastapi to handle OCR processing.But the accuracy was not good enough, so i have used cloud based ocr OPenai vision API for better accuracy. it's also not that accurate as expected but better than open source OCR.

# finally i have tested comprehensive multiple documents and edge cases some time llm fails to extract correct fields due to bad OCR output or complex document structure. so i have added confidence score based on ocr and ai confidence to route low confidence claims to MANUAL_REVIEW.

# Added langsmith tracing for debugging and monitoring LLM calls and responses.