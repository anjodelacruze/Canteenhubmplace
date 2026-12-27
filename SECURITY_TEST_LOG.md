CanteenHub Mplace — Security Test Log

Project: CanteenHub Mplace
Technology Stack: HTML, CSS, JavaScript, Supabase, PostgreSQL
Test Date: December 27, 2026
Environment: Live Supabase Database
Test Category: Order Status Integrity
Test Status: PASSED

⸻

1. Security Test Overview

This document records a database-level security test performed on the CanteenHub Mplace order management system.

The objective was to verify that orders marked as Cancelled cannot be changed to another status through direct PostgreSQL database updates.

This protection preserves order status integrity and prevents cancelled orders from being accidentally or improperly reopened.

2. Security Controls Implemented

The order management system includes four protection layers.

Layer 1: User Interface Protection

* Status dropdowns are disabled for cancelled orders.
* A Status Locked indicator is displayed.
* Administrators cannot accidentally change cancelled orders through the normal interface.

Layer 2: JavaScript Validation

The updateOrder() function checks the existing order status before attempting an update.

If an order is already cancelled, the function prevents the update.

Layer 3: Supabase Query Filtering

The application uses a conditional update filter:

.neq("status", "Cancelled")

This prevents the corresponding application update query from modifying records whose status is already Cancelled.

Layer 4: PostgreSQL Database Trigger

A PostgreSQL trigger enforces the cancellation rule at the database level.

The trigger rejects status changes when an order’s existing status is Cancelled.

This protection operates independently of the application’s user interface and JavaScript validation.

3. Test Case: Cancelled Order Status Protection

Test ID: SEC-ORD-001
Test Order: E5DE624B
Initial Status: Cancelled
Attempted Status: Completed
Test Method: Direct SQL UPDATE
Expected Result: Database rejects the update.

Actual Results

* PostgreSQL trigger rejected the attempted status change.
* The order was not updated.
* The order remained in Cancelled status.
* No production order was reopened during the test.

Result: PASSED

The observed behavior matched the expected result.

4. Security Validation Summary

Security Control	Status
Disabled status dropdown	Implemented
Status Locked indicator	Implemented
JavaScript update validation	Implemented
Supabase conditional update filter	Implemented
PostgreSQL trigger	Implemented
Direct SQL cancellation test	PASSED

The implementation status is based on the development and testing records reported by the project developer.

5. Additional Tests Recommended

Test ID	Scenario	Expected Result	Status
SEC-ORD-002	Cancelled → Preparing	Rejected	Pending
SEC-ORD-003	Cancelled → Pending	Rejected	Pending
SEC-ORD-004	Pending → Cancelled	Allowed for authorized users	Pending
SEC-ORD-005	Unauthorized order update	Rejected	Pending
SEC-ORD-006	Concurrent order updates	Consistent final state	Pending
SEC-ORD-007	Direct API update of cancelled order	Rejected	Pending

6. Security Notes

This test confirms that the PostgreSQL trigger rejected one attempted direct SQL status change from Cancelled to Completed.

It does not establish that the entire database or application is free from security vulnerabilities.

Additional verification is required for:

* Row Level Security (RLS) policies
* Authentication and authorization
* Staff account permissions
* Payment validation
* Inventory transaction consistency
* API security
* Customer data protection
* Backup and recovery

7. Conclusion

SEC-ORD-001: PASSED

The CanteenHub Mplace PostgreSQL database successfully rejected the tested attempt to change a cancelled order to completed.

This represents an improvement in order management integrity by enforcing the cancellation rule at the database level.

Further testing will continue as part of the project’s pre-launch security and reliability review.

⸻

Project: CanteenHub Mplace
Developer: Anjo Dela Cruz
Development Approach: AI-Assisted Web Application Development
Document Type: Security Testing Record
Last Updated: December 27, 2026