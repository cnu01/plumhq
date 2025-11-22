import axios from 'axios';
import FormData from 'form-data';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// ES Module equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configuration
const API_BASE_URL = process.env.API_URL || 'http://localhost:5001';
const API_ENDPOINT = `${API_BASE_URL}/api/claims/submit`;

// Paths
const TEST_CASES_FILE = join(__dirname, '..', '..', 'docs', 'test_cases_comprehensive.json');
const TEST_DOCS_DIR = join(__dirname, '..', '..', 'test_documents');
const RESULTS_FILE = join(__dirname, '..', 'test_results_adjudication.json');
const LOG_FILE = join(__dirname, '..', 'test_execution.log');

// ANSI color codes for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m'
};

// Logging utilities
const logs = [];

const log = (message, level = 'INFO') => {
  const timestamp = new Date().toISOString();
  const logEntry = `[${timestamp}] [${level}] ${message}`;
  logs.push(logEntry);
  
  let colorCode = colors.reset;
  switch (level) {
    case 'SUCCESS': colorCode = colors.green; break;
    case 'ERROR': colorCode = colors.red; break;
    case 'WARN': colorCode = colors.yellow; break;
    case 'INFO': colorCode = colors.blue; break;
  }
  
  console.log(`${colorCode}${logEntry}${colors.reset}`);
};

const saveLogs = () => {
  writeFileSync(LOG_FILE, logs.join('\n'), 'utf-8');
  log(`Logs saved to ${LOG_FILE}`, 'INFO');
};

// Load test cases
const loadTestCases = () => {
  const data = readFileSync(TEST_CASES_FILE, 'utf-8');
  return JSON.parse(data);
};

// Find document file for test case
const findDocumentFile = (testId) => {
  const testDir = join(TEST_DOCS_DIR, testId, 'input');
  
  if (!existsSync(testDir)) {
    throw new Error(`Test directory not found: ${testDir}`);
  }
  
  const files = readdirSync(testDir);
  const pngFile = files.find(f => f.endsWith('.png'));
  
  if (!pngFile) {
    throw new Error(`No PNG file found in ${testDir}`);
  }
  
  return join(testDir, pngFile);
};

// Load expected result
const loadExpectedResult = (testId) => {
  const expectedFile = join(TEST_DOCS_DIR, testId, 'expected.json');
  
  if (!existsSync(expectedFile)) {
    return null;
  }
  
  const data = readFileSync(expectedFile, 'utf-8');
  return JSON.parse(data);
};

// Submit claim to API
const submitClaim = async (memberId, documentPath) => {
  try {
    const form = new FormData();
    form.append('member_id', memberId);
    form.append('document', readFileSync(documentPath), {
      filename: documentPath.split('/').pop(),
      contentType: 'image/png'
    });
    
    const response = await axios.post(API_ENDPOINT, form, {
      headers: {
        ...form.getHeaders()
      },
      timeout: 60000 // 60 second timeout
    });
    
    return {
      success: true,
      data: response.data
    };
  } catch (error) {
    if (error.response) {
      return {
        success: false,
        error: error.response.data,
        status: error.response.status
      };
    } else {
      return {
        success: false,
        error: error.message
      };
    }
  }
};

// Compare actual vs expected result
const compareResults = (actual, expected) => {
  const issues = [];
  
  // Compare decision
  if (actual.decision !== expected.expected_decision) {
    issues.push({
      field: 'decision',
      expected: expected.expected_decision,
      actual: actual.decision,
      severity: 'CRITICAL'
    });
  }
  
  // Compare claimed amount (allow 10% tolerance)
  const expectedClaimed = expected.expected_result.claimed_amount;
  const actualClaimed = actual.claimed_amount;
  if (expectedClaimed && Math.abs(actualClaimed - expectedClaimed) > expectedClaimed * 0.1) {
    issues.push({
      field: 'claimed_amount',
      expected: expectedClaimed,
      actual: actualClaimed,
      severity: 'MEDIUM'
    });
  }
  
  // Compare approved amount (allow 10% tolerance)
  const expectedApproved = expected.expected_result.approved_amount;
  const actualApproved = actual.approved_amount;
  if (expectedApproved !== undefined && Math.abs(actualApproved - expectedApproved) > (expectedApproved * 0.1 + 1)) {
    issues.push({
      field: 'approved_amount',
      expected: expectedApproved,
      actual: actualApproved,
      severity: 'HIGH'
    });
  }
  
  // Compare rejection reasons (if decision is REJECTED)
  if (actual.decision === 'REJECTED') {
    const expectedReasons = expected.expected_result.rejection_reasons || [];
    const actualReasons = actual.rejection_reasons || [];
    
    // Check if at least one expected reason is present
    const hasExpectedReason = expectedReasons.some(r => actualReasons.includes(r));
    if (expectedReasons.length > 0 && !hasExpectedReason) {
      issues.push({
        field: 'rejection_reasons',
        expected: expectedReasons,
        actual: actualReasons,
        severity: 'HIGH'
      });
    }
  }
  
  // Compare copay amount (if applicable)
  const expectedCopay = expected.expected_result.copay_amount;
  const actualCopay = actual.copay_amount;
  if (expectedCopay !== undefined && Math.abs((actualCopay || 0) - expectedCopay) > 10) {
    issues.push({
      field: 'copay_amount',
      expected: expectedCopay,
      actual: actualCopay,
      severity: 'LOW'
    });
  }
  
  // Compare network discount (if applicable)
  const expectedDiscount = expected.expected_result.network_discount;
  const actualDiscount = actual.network_discount;
  if (expectedDiscount !== undefined && Math.abs((actualDiscount || 0) - expectedDiscount) > 10) {
    issues.push({
      field: 'network_discount',
      expected: expectedDiscount,
      actual: actualDiscount,
      severity: 'LOW'
    });
  }
  
  // Check confidence score threshold
  if (actual.confidence_score < 0.5) {
    issues.push({
      field: 'confidence_score',
      expected: '> 0.5',
      actual: actual.confidence_score,
      severity: 'MEDIUM'
    });
  }
  
  return {
    passed: issues.filter(i => i.severity === 'CRITICAL' || i.severity === 'HIGH').length === 0,
    issues
  };
};

// Run single test case
const runTestCase = async (testCase) => {
  const testId = testCase.id;
  const testName = testCase.name;
  
  log(`\n${'='.repeat(80)}`, 'INFO');
  log(`Running ${testId}: ${testName}`, 'INFO');
  log(`${'='.repeat(80)}`, 'INFO');
  
  const result = {
    test_id: testId,
    test_name: testName,
    category: testCase.category,
    member_id: testCase.member.member_id,
    timestamp: new Date().toISOString(),
    status: 'PENDING',
    execution_time_ms: 0
  };
  
  const startTime = Date.now();
  
  try {
    // Find document file
    log(`Looking for document file...`, 'INFO');
    const documentPath = findDocumentFile(testId);
    log(`✓ Found document: ${documentPath}`, 'SUCCESS');
    
    // Load expected result
    const expected = loadExpectedResult(testId);
    if (expected) {
      log(`✓ Loaded expected result`, 'SUCCESS');
    } else {
      log(`⚠ No expected result file found`, 'WARN');
    }
    
    // Submit claim
    log(`Submitting claim to API...`, 'INFO');
    const response = await submitClaim(testCase.member.member_id, documentPath);
    
    result.execution_time_ms = Date.now() - startTime;
    
    if (!response.success) {
      log(`✗ API request failed: ${response.error}`, 'ERROR');
      result.status = 'FAILED';
      result.error = response.error;
      result.api_status = response.status;
      return result;
    }
    
    log(`✓ API request successful`, 'SUCCESS');
    
    // Extract actual result
    const actualResult = response.data.data;
    result.actual_result = actualResult;
    
    // Log key details
    log(`Decision: ${colors.bright}${actualResult.decision}${colors.reset}`, 'INFO');
    log(`Claimed Amount: ₹${actualResult.claimed_amount}`, 'INFO');
    log(`Approved Amount: ₹${actualResult.approved_amount}`, 'INFO');
    log(`Confidence Score: ${actualResult.confidence_score}`, 'INFO');
    
    if (actualResult.rejection_reasons && actualResult.rejection_reasons.length > 0) {
      log(`Rejection Reasons: ${actualResult.rejection_reasons.join(', ')}`, 'INFO');
    }
    
    if (actualResult.copay_amount) {
      log(`Copay Amount: ₹${actualResult.copay_amount}`, 'INFO');
    }
    
    if (actualResult.network_discount) {
      log(`Network Discount: ₹${actualResult.network_discount}`, 'INFO');
    }
    
    if (actualResult.adjustment_flags && actualResult.adjustment_flags.length > 0) {
      log(`Flags: ${actualResult.adjustment_flags.join(', ')}`, 'INFO');
    }
    
    // Compare with expected result
    if (expected) {
      log(`\nComparing with expected result...`, 'INFO');
      const comparison = compareResults(actualResult, expected);
      result.comparison = comparison;
      
      if (comparison.passed) {
        log(`✓ Test PASSED`, 'SUCCESS');
        result.status = 'PASSED';
      } else {
        log(`✗ Test FAILED - Issues found:`, 'ERROR');
        comparison.issues.forEach(issue => {
          const severity = issue.severity === 'CRITICAL' || issue.severity === 'HIGH' ? 'ERROR' : 'WARN';
          log(`  [${issue.severity}] ${issue.field}: Expected=${JSON.stringify(issue.expected)}, Actual=${JSON.stringify(issue.actual)}`, severity);
        });
        result.status = 'FAILED';
      }
    } else {
      log(`⚠ No expected result to compare - marking as PASSED (manual review needed)`, 'WARN');
      result.status = 'PASSED';
    }
    
  } catch (error) {
    log(`✗ Test execution error: ${error.message}`, 'ERROR');
    result.status = 'ERROR';
    result.error = error.message;
    result.execution_time_ms = Date.now() - startTime;
  }
  
  return result;
};

// Main test runner
const runAllTests = async () => {
  console.log(`${colors.bright}${colors.cyan}`);
  console.log('╔' + '═'.repeat(78) + '╗');
  console.log('║' + ' '.repeat(78) + '║');
  console.log('║' + '  OPD Claim Adjudication - Comprehensive Test Suite'.padEnd(78) + '║');
  console.log('║' + ' '.repeat(78) + '║');
  console.log('╚' + '═'.repeat(78) + '╝');
  console.log(colors.reset);
  
  log(`API Endpoint: ${API_ENDPOINT}`, 'INFO');
  log(`Test Cases File: ${TEST_CASES_FILE}`, 'INFO');
  log(`Test Documents Directory: ${TEST_DOCS_DIR}`, 'INFO');
  log(`Results File: ${RESULTS_FILE}`, 'INFO');
  
  // Load test cases
  log(`\nLoading test cases...`, 'INFO');
  const testData = loadTestCases();
  const testCases = testData.test_cases;
  log(`✓ Loaded ${testCases.length} test cases`, 'SUCCESS');
  
  // Check API availability
  log(`\nChecking API availability...`, 'INFO');
  try {
    await axios.get(`${API_BASE_URL}/health`, { timeout: 5000 });
    log(`✓ API is available`, 'SUCCESS');
  } catch (error) {
    log(`✗ API is not available. Please start the backend server first.`, 'ERROR');
    log(`  Run: cd backend && npm start`, 'ERROR');
    process.exit(1);
  }
  
  // Run tests
  const results = {
    summary: {
      total: testCases.length,
      passed: 0,
      failed: 0,
      error: 0,
      execution_start: new Date().toISOString(),
      execution_end: null,
      total_execution_time_ms: 0
    },
    test_results: []
  };
  
  const overallStartTime = Date.now();
  
  for (const testCase of testCases) {
    const result = await runTestCase(testCase);
    results.test_results.push(result);
    
    if (result.status === 'PASSED') results.summary.passed++;
    else if (result.status === 'FAILED') results.summary.failed++;
    else if (result.status === 'ERROR') results.summary.error++;
    
    // Small delay between tests to avoid overwhelming the API
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  results.summary.total_execution_time_ms = Date.now() - overallStartTime;
  results.summary.execution_end = new Date().toISOString();
  
  // Save results
  log(`\nSaving test results...`, 'INFO');
  writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2), 'utf-8');
  log(`✓ Results saved to ${RESULTS_FILE}`, 'SUCCESS');
  
  // Save logs
  saveLogs();
  
  // Print summary
  console.log(`\n${colors.bright}${colors.cyan}`);
  console.log('╔' + '═'.repeat(78) + '╗');
  console.log('║' + ' '.repeat(78) + '║');
  console.log('║' + '  TEST EXECUTION SUMMARY'.padEnd(78) + '║');
  console.log('║' + ' '.repeat(78) + '║');
  console.log('╚' + '═'.repeat(78) + '╝');
  console.log(colors.reset);
  
  log(`Total Tests: ${results.summary.total}`, 'INFO');
  log(`${colors.green}✓ Passed: ${results.summary.passed}${colors.reset}`, 'SUCCESS');
  log(`${colors.red}✗ Failed: ${results.summary.failed}${colors.reset}`, results.summary.failed > 0 ? 'ERROR' : 'INFO');
  log(`${colors.yellow}⚠ Errors: ${results.summary.error}${colors.reset}`, results.summary.error > 0 ? 'WARN' : 'INFO');
  log(`Total Execution Time: ${(results.summary.total_execution_time_ms / 1000).toFixed(2)}s`, 'INFO');
  
  // Category breakdown
  log(`\nResults by Category:`, 'INFO');
  const categories = {};
  results.test_results.forEach(r => {
    if (!categories[r.category]) {
      categories[r.category] = { total: 0, passed: 0, failed: 0, error: 0 };
    }
    categories[r.category].total++;
    if (r.status === 'PASSED') categories[r.category].passed++;
    else if (r.status === 'FAILED') categories[r.category].failed++;
    else if (r.status === 'ERROR') categories[r.category].error++;
  });
  
  Object.entries(categories).forEach(([category, stats]) => {
    const passRate = ((stats.passed / stats.total) * 100).toFixed(1);
    const color = stats.passed === stats.total ? colors.green : stats.failed > 0 ? colors.red : colors.yellow;
    log(`  ${color}${category}: ${stats.passed}/${stats.total} passed (${passRate}%)${colors.reset}`, 'INFO');
  });
  
  // Failed tests detail
  if (results.summary.failed > 0) {
    log(`\n${colors.red}Failed Tests:${colors.reset}`, 'ERROR');
    results.test_results
      .filter(r => r.status === 'FAILED')
      .forEach(r => {
        log(`  ${r.test_id}: ${r.test_name}`, 'ERROR');
        if (r.comparison && r.comparison.issues) {
          r.comparison.issues
            .filter(i => i.severity === 'CRITICAL' || i.severity === 'HIGH')
            .forEach(issue => {
              log(`    - ${issue.field}: Expected ${JSON.stringify(issue.expected)}, Got ${JSON.stringify(issue.actual)}`, 'ERROR');
            });
        }
      });
  }
  
  console.log();
  log(`✓ Test execution complete!`, 'SUCCESS');
  log(`  Results: ${RESULTS_FILE}`, 'INFO');
  log(`  Logs: ${LOG_FILE}`, 'INFO');
  console.log();
  
  // Exit with appropriate code
  process.exit(results.summary.failed > 0 || results.summary.error > 0 ? 1 : 0);
};

// Run the tests
runAllTests().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
