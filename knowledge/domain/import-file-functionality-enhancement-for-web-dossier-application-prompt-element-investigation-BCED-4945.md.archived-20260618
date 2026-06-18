---
title: Import File Functionality Enhancement for Web-Dossier Application Prompt Element Investigation
type: domain
tags: [prompt, import, webstation, bi-web, authoring, element-import, qualification]
source: qa-plan-orchestrator/BCED-4945
source_files: ""
created_at: 2026-04-19T01:51:08.489Z
updated_at: 2026-04-19T01:51:08.489Z
status: draft
---


This article documents the systematic investigation of MicroStrategy prompt types that support the "Allow element import" functionality, part of the broader BCED-4945 web-dossier import file enhancement initiative. The investigation confirms that only 2 of 6 prompt types support element import capabilities through a dedicated Qualification tab interface.

## Key Facts

• **Supported prompt types**: Only Attribute Qualification and Hierarchy Qualification prompts support "Allow element import" toggle
• **Access mechanism**: Import capability is enabled via checkbox on the Qualification tab (present only in supported types)
• **Test environment**: BiWeb instance at tec-l-1183620.labs.microstrategy.com using MicroStrategy Tutorial project
• **Created test objects**: 4 import-enabled prompts saved to Shared Reports > BCED-4945 for QA validation
• **Multi-section support**: Attribute Qualification prompts with predefined attribute lists enable import across all qualification sections
• **Unsupported types**: Element List, Value Prompt (Expression Constant), Metric Qualification, and Object Prompt lack import functionality
• **UI pattern**: Import-enabled prompts display "Import file..." button in their respective qualification dialogs
• **Comprehensive coverage**: QA plan includes 9 canonical sections covering EndToEnd, Core Functional Flows, Error Handling, Regression, Compatibility, Security, i18n, Accessibility, and Performance scenarios

## Related

[[import-prompt-progress]] - Import prompt investigation methodology and findings
[[prompt-file-import-datatransfer]] - File import data transfer mechanisms
[[admin-modeling-application-url]] - Application configuration for import functionality

## Evidence

Investigation conducted on BiWeb environment with systematic creation and testing of all 6 MicroStrategy prompt types. Test prompts created include single-attribute qualifications (Category, Subcategory), hierarchy qualifications, and multi-section attribute qualifications with 5 attributes. QA plan acceptance review confirms comprehensive coverage across all functional areas with resolution of blocking findings BF-1 (Performance/Resilience section) and BF-2 (Browse Values Dialog regression scenario).