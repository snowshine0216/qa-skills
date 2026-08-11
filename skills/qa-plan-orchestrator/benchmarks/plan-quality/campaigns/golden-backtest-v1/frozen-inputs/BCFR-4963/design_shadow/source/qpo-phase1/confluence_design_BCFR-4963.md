# Confluence Design: BCFR-4963

Source: https://microstrategy.atlassian.net/wiki/spaces/~609d3d028cbda700684acd9d/pages/6442582234

<details>
<summary>Expand Details</summary>

- Do NOT delete any sections below from the template. You may add new sections if necessary. If an existing section is not applicable, simply indicate it is NA with a brief description
- For any questions/feedback for this Design template, please reach out to Divisional Architects.

</details>

## 1. Introduction

### 1.1 Purpose / Requirements

#### 1.1.1 Background & Workflow:

DDA + Dynamic requires executing the dashboard twice.

**In the first round**, RWD Engine collects templates for MCE to create runtime report instances in DSSDocumentTask.cpp.

<details>
<summary>Expand Details</summary>

```
> MIXTBFCT_64.dll!CDSSRWDataModel::hCollectAnalysisTemplate(int iNodeIndex, std::vector > & orvReportInstances, std::vector > & orvAnalysisTemplates, std::vector > & orvHasFG, std::set ,std::allocator > & orvNodeIndicesCollected, std::set ,std::allocator > & orsAIChatbotViewIndices) Line 23615 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hCollectAnalysisTemplate(ICDSSRWNode * ipNode, std::vector > & orvReportInstances, std::vector > & orvAnalysisTemplates, std::vector > & orvHasFG, std::set ,std::allocator > & orvNodeIndicesCollected, std::set ,std::allocator > & orsAIChatbotViewIndices) Line 23284 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hCollectAnalysisTemplate(ICDSSRWNode * ipNode, std::vector > & orvReportInstances, std::vector > & orvAnalysisTemplates, std::vector > & orvHasFG, std::set ,std::allocator > & orvNodeIndicesCollected, std::set ,std::allocator > & orsAIChatbotViewIndices) Line 23369 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hCollectAnalysisTemplate(ICDSSTemplate * ipDATemplates, std::vector > & orvReportInstances, std::vector > & orvAnalysisTemplates, std::vector > & orvHasFG, std::set ,std::allocator > & orsAIChatbotViewIndices) Line 23505 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hProcessDirectAccessTemplate(bool ibInitialRun) Line 27714 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hDataModelAnalysisForInit(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, bool ibIsDDA) Line 25999 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitNew(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumDSSRWDataModelInitMode iInitMode) Line 28675 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitDataModel(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 282 C++
MIXTBFCT_64.dll!CDSSRWDataModel::InitWithMode(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 400 C++
MSTRSvr2_64.dll!DSSDocumentExecuteTask::Run() Line 880 C++
```

</details>

Then RWD Engine processes dynamic default selectors in DSSDocumentDataPreparationTask.cpp.

<details>
<summary>Expand Details</summary>

```
> MIXTBFCT_64.dll!DynamicSelectionHelper::ProcessControlSeletions(int iIndex, std::vector > & orvAffectedUC) Line 150 C++
MIXTBFCT_64.dll!DynamicSelectionHelper::PopulateDefaultSeletions() Line 113 C++
MIXTBFCT_64.dll!CDSSRWDataModel::ProcessDynamicDefaultSelection() Line 36403 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hDataModelEvaluateForInit(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumEvaluationType iEvaluateType) Line 26156 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitNew(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumDSSRWDataModelInitMode iInitMode) Line 28680 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitDataModel(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 282 C++
MIXTBFCT_64.dll!CDSSRWDataModel::InitWithMode(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 400 C++
MSTRSvr2_64.dll!DSSDocumentDataPreparationTask::Run() Line 234 C++
```

</details>

After processing dynamic default selectors, RWD Engine applies them to target UCs and collects affected grids.

<details>
<summary>Expand Details</summary>

```
> MIXTBFCT_64.dll!DynamicSelectionHelper::ApplyUnitConditionToNodeModel(std::vector > & irvUCNodeIndex) Line 334 C++
MIXTBFCT_64.dll!DynamicSelectionHelper::PopulateDefaultSeletions() Line 134 C++
MIXTBFCT_64.dll!CDSSRWDataModel::ProcessDynamicDefaultSelection() Line 36403 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hDataModelEvaluateForInit(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumEvaluationType iEvaluateType) Line 26156 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitNew(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumDSSRWDataModelInitMode iInitMode) Line 28680 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitDataModel(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 282 C++
MIXTBFCT_64.dll!CDSSRWDataModel::InitWithMode(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 400 C++
MSTRSvr2_64.dll!DSSDocumentDataPreparationTask::Run() Line 234 C++
```

</details>

When RWD Engine evaluates the grids, it skips these target grids.

<details>
<summary>Expand Details</summary>

```
> MIXTBFCT_64.dll!CDSSRWDataModel::hNodeEvaluation(int iIndex, ICDSSEvaluationPU * ipEvalPU, int iJobID, int & ioEvaluationID, MBase::RefContainer > & irvEvaluations, std::vector > & irvEvals) Line 24063 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hNodesEvaluation(std::set ,std::allocator > & isNodeIndicesToEval, ICDSSReadBlockStream * ipReadBlockStream, ICDSSEvaluationPU * ipEvalPU, int iJobID, int & ioEvaluationID, MBase::RefContainer > & irvEvaluations, std::vector > & irvEvals, std::set ,std::allocator > & rsAIChatbotViews2Eval) Line 33530 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hOnDmdEvaluation(ICDSSReadBlockStream * ipReadBlockStream, ICDSSEvaluationPU * ipEvalPU, int iJobID, int & ioEvaluationID, MBase::RefContainer > & irvEvaluations, std::vector > & irvEvals, std::set ,std::allocator > & rsAIChatbotViews2Eval) Line 33557 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hDataModelEvaluateForInit(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumEvaluationType iEvaluateType) Line 26200 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitNew(ICDSSDocumentInstance * pDocumentInstance, ICDSSReadBlockStream * ipReadBlockStream, EnumDSSRWDataModelInitMode iInitMode) Line 28680 C++
MIXTBFCT_64.dll!CDSSRWDataModel::hInitDataModel(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 282 C++
MIXTBFCT_64.dll!CDSSRWDataModel::InitWithMode(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 400 C++
MSTRSvr2_64.dll!DSSDocumentDataPreparationTask::Run() Line 234 C++
```

</details>

**In the second round**, RWD Engine updates runtime report instances and evaluates the skipped grids.

<details>
<summary>Expand Details</summary>

```
> MIXTBFCT_64.dll!CDSSRWDataModel::hProcessDynamicUCAffectedViews() Line 36237 C++
MIXTBFCT_64.dll!CDSSRWDataModel::InitWithMode(ICDSSDocumentInstance * pDocumentInstance, EnumDSSRWDataModelInitMode iInitMode) Line 415 C++
MSTRSvr2_64.dll!DSSDocumentDataPreparationTask::Run() Line 234 C++
```

</details>

### 1.2 Customer Issue:

#### 1.2.1 Nuqleous:

In the customer's Load Page on Demand dashboard, a dynamic filter exists in the current chapter. The customer found the entire chapter always evaluates regardless of the on-demand level setting. A complex non-current page causes poor dashboard initial run performance.

##### 1.2.1.1 Root Cause:

In DDA + Dynamic workflow, during the first execution round, when collecting target grids, the dashboard's on-demand execution is ignored; all targets are collected into `msDynamicUCAffectedViews`.

In the second round, IServer directly evaluates all grids in `msDynamicUCAffectedViews`.

#### 1.2.2 METRO Digital GmbH:

In the customer's Load Page on Demand dashboard, the current chapter includes a dynamic parameter filter. The customer noticed some grids also evaluate during the initial dashboard run.

##### 1.2.1.1 Root Cause:

In parameter DDA + Dynamic workflow, the first execution round collects all grids using the parameter into `msDynamicUCAffectedViews`.

In the second round, IServer directly evaluates all grids in `msDynamicUCAffectedViews`.

### 1.3 Deployment Type Support

*Is the current feature supported/In-Scope for each deployment type based on PM Requirements? Is this feature also enabled by default or does it require feature flag to be turned on?*

[!info]
Details of different deployment types supported are described here Cloud Offerings .

VMware Tanzu Kubernetes Cluster is available for Internal Tec Development/Testing for Containerized deployment. For More info: Tanzu Kubernetes Cluster Guide
| **Deployment Offer** | **Deployment Type** | **In Scope (Yes/No) ** | **Default behavior ** ** Disabled/Enabled/NA** | **Description ** Provide Justification |
| --- | --- | --- | --- | --- |
| MCE (MicroStrategy Cloud Environment) - **(AWS, Azure)** | VM | | | |
| MEP (MicroStrategy Enterprise Platform) - **OnPrem ** | OnPrem | | | |
| MCG - (MicroStrategy Cloud for Government) - **FedRAMP (AWS)** | Container | | | |
| MCE (MicroStrategy Cloud Environment) - ** (GCP) (*Azure 2024)** | Container | | | |
| VMWare (Internal Testing) | Container | | | |
| Customer Managed Cloud (CMC) (*2024) | Container | | | |
| MCP (MicroStrategy Cloud Platform) | VM | | | |

- Future planned releases

## 2. Design

### 2.1 System Design

#### 2.1.1 Root Cause Analysis

The root cause shows that the on-demand mechanism is ignored for all grids targeted by the dynamic UC/parameter filter during both the first and second rounds of execution.

#### 2.1.2 Proposed Solutions

Intuition suggests resolving the issue by considering the on-demand mechanism during the first or second execution round.

So there are 2 natural solutions as below:

| **Round** | **Proposed Action** |
| --- | --- |
| 1 | First Round Execution | Apply the on demand mechanism and skip the unnecessary grids before we add them to `msDynamicUCAffectedViews`. |
| 2 | Second Round Execution | Skip updating runtime report instances and the evaluation for unnecessary grids by applying the on demand mechanism. |

### 2.1.3 Final Solution

Considering the on-demand mechanism is already quiet complex in RWD Engine side, just like:

- Load page/chapter/panel on demand
- Load info window on demand
- Export auto page level on demand optimization
- Dashboard level filter on demand mechanism
- Global ICS on demand mechanism
- Parameter load page/chapter/panel on demand mechanism
- Export invisible panels
- KPI Watcher execution optimize
- Semi Join Execution

It's not a good idea to copy these logic to dynamic workflow. We should reuse the existing on demand mechanism logic in the current workflow.

In BCFR-3565 Enhance dashboard incremental rendering to further improve performance , the first execution round of the DDA dynamic dashboard is not incremental; only the second round evaluates incrementally. Thus, all view evaluations are postponed to the second round.

From this perspective, setting the dynamic UCs affected views evaluation to the second round is redundant. Remove the logic in dynamic workflow and the dynamic workflow parameter when incremental rendering is enabled.

### 2.2 Components

List and describe the major components and/or services of this feature. This should cover all parts of the platform that will need to be modified to support the feature. Examples may include Class Diagram, Component Diagrams etc.

#### 2.2.1 <Component 1>

### 2.3 Data Model

Describe the intended data model and/or any changes required to existing data (such as the object model, Database Schema). Describe how the data would change as the feature's operations are evaluated.

### 2.4 APIs

#### 2.4.1 API Changes Summary

#### 2.4.2 Workflow Integration

Describe how we intend to use the API(s) for this feature. Include details:

- Integration Across Services - Add a Sequence diagrams of APIS to be executed in a defined order with integration across services such as Workstation, Library, Server etc. to execute required workflow.
- Integration based on Personas (ex. Admin, analyst, developer) - Identify major workflows as per the UX, and incorporate those workflow in the Sequence Diagram based on Personas.

<add Sequence Diagram>

## 3. Non-functional requirements (NFRs)

### **3.1 Security 🔗 ** **Best Practices**

Are there any security implications related to this feature? Such as encryption, secure data at rest, secure API, and others. Highlight any security risks that we can identify.

[!info]
Note: Do not modify the checklist. Please, select the options as applicable. Further details should be provided in the "DETAILS" section based on the selection. This is applicable for all following sections.

Review of SELECTION is **MANDATORY **for design approval. They are moved under "Expand" Section to improve readability. **SELECTION**

<details>
<summary>Expand Details</summary>

4093
1401fd04-f2e4-41cd-a91a-eec914db010d
incomplete
Review Data at Rest

4094
06c12fd1-d0a2-4bd1-bc00-be5342bfcf9b
incomplete
Feature doesn't change/impact Security of Data at Rest as No changes/introduction of sensitive data or configuration

4095
ac2a5b57-a6e4-46c8-83e6-17ce79d3d122
incomplete
Feature impacts Security of Data at Rest

4096
77c39719-9f56-497b-b2c9-9fbfdae1d17e
incomplete
Details have been provided explaining how Data is Stored Securely (ex. Encryption)

4097
23ce679d-d1a3-4aed-abd0-2987333620ec
incomplete
Sensitive Data is being stored in DB

4098
e3f239b2-a5ca-4d0d-aabc-843e6866226d
incomplete
Sensitive Data is being stored in FileSystem (ex. New Config file , or additional configurations data added to existing Config file)

4099
013ffa90-ac98-4f08-bc4f-b6e22f353f5a
incomplete
Sensitive Data is being stored on Client (Browser / Mobile / Workstation etc.) File Systems / Local Storage

4100
ed93394c-6c32-4d47-baf2-4313666a37d5
incomplete
Data Access controlled through Privileges

4101
6f980d35-e1c8-40ad-a4ea-6ea310986f6e
incomplete
Review Data in Transit

4102
dd306cf5-f9f2-418d-bee6-813e958ea769
incomplete
Feature doesn't change/impact Security of Data in Transit (This is not normal)

4103
1a59c919-0696-410d-b002-0ef580fb3019
incomplete
Feature impacts Security of Data in Transit

4104
3c33a8a8-53ec-40e7-b129-ab4c0f38290d
incomplete
New Services (MicroServices) or Backend Jobs are Introduced

4105
54e8d441-0c98-41be-b9c1-27026a37a82f
incomplete
New APIs are Introduced , or New Code is being introduced which processes User Supplied Data

4106
a11025c3-ec2d-4553-a202-7a2e980f3326
incomplete
Security best practices are being applied (Data Validation, Encoding, etc. ) and described in API Section or in the details below

4107
a25a7a3e-2060-4610-bb14-28e8358b86a4
incomplete
Changes in Client Tools/Components which calls External services

4108
222ca81d-3dc2-4476-9636-45b48052ed13
incomplete
Security best practices are being applied (Data Validation, Encoding, etc. ) and described in API Section or in the details below

4109
fa4024a4-2bf2-4a00-ae67-0ae3d6fe4a53
incomplete
Review Input Data Validation and Output Data Sanitization

4110
59b8517e-186c-4c2d-9107-9cf93f145071
incomplete
Review Authentication

4111
4c47e9c5-741f-4c34-9d1b-76526087724b
incomplete
Feature introduces APIs which are publicly accessible without requiring authentication (This is not normal)

4112
61e2fb4c-4601-4477-b90c-919ac7170a7c
incomplete
Feature APIs requires User Authentication

4113
e8a8bd54-55d5-46bc-8e2f-d03b4b9dda00
incomplete
New MicroService has been introduced

4114
b54c7f79-23fa-4070-9f5e-85dc453ff0af
incomplete
Service to Service Authentication details have been provided

4115
5392542a-a9f8-47ec-be9b-2f410269dff8
incomplete
Database Service / Connection has been introduced

4116
f942adb6-0e68-49bc-81be-557191f09f51
incomplete
Database access follows Principle of Least Privileges, and details have been documented

4117
a56d031c-ad2a-49c3-b56a-43124106bef2
incomplete
Encryption details for the DB connection has been provided, and connection will be encrypted (TLS) by default

4118
f689e42d-25b4-44d3-8cf8-7550a2896685
incomplete
Review Authorization

4119
26125e70-41aa-4843-96f7-ee002ab326e7
incomplete
Details for Role based access and error handling has been provided

</details>

**DETAILS**

Add details based on the selection above

### **3.2 Scalability 🔗 ** **Best Practices**

What are the scalability requirements of the feature? Such as data volume, response time, concurrency, resource constraints, and others.

**SELECTION**

<details>
<summary>Expand Details</summary>

4120
63292b66-751f-4994-89e5-5307dbb99224
incomplete
Review Scalability

4121
2d8bc3d1-bf6c-4b0f-b1fd-4b8c196b579e
incomplete
Synchronous vs Asynchronous execution details has been documented

4122
63fb0468-5e42-4933-b399-9167e3ed9a5e
incomplete
Horizontal Scaling is supported

4123
3e3bef4f-a899-4eeb-9fec-2e341799eb11
incomplete
Data Volume

</details>

**DETAILS**

Add details based on the selection above

### **3.3 Performance & Stability 🔗 ** **Best Practices**

*What are the performance targets for this feature? Please describe any potential performance impacts and how the design will mitigate them. ex. How many requests are expected and what's the expected response time? This includes information about supporting high-availability and disaster recovery if applicable*

**SELECTION**

<details>
<summary>Expand Details</summary>

4124
b572f5c1-5238-4932-a413-4300abf4a11e
incomplete
Review Performance Criteria

4125
0e1b5f22-3dc0-4efa-8b4d-a8bb5f5bb694
incomplete
Documentation has been provided with details on Performance expectations specified in the feature

</details>

**DETAILS**

Add details on how the implementation meets the performance criteria

### **3.4 Error and exception handling 🔗 ** **Best Practices**

Please describe the types of errors that may occur and how the design will account for those errors.

#### 3.4.1 System Errors (*Ex. Application Crashes, Restart, Timeout, Network Slowness or offline mode)*

#### 3.4.2 Configuration & Deployment Errors (*Ex. Invalid/missing required Configuration)*

#### 3.4.3 User Or Functional Errors (*Ex. Invalid/missing Input, Authentication/Authorization Error)*

### **3.5 Logging 🔗 ** **Best Practices**

Describe how the feature will adhere to the logging guidelines outline in the MSTR developer guide. Note: The guidelines do not cover client-side logging techniques, so if this is a UI-related feature please describe how you will debug issues at runtime.

**SELECTION**

<details>
<summary>Expand Details</summary>

4126
6b3ed4b4-3929-43a9-b52f-d5302ef9b408
incomplete
Review Selection

4127
e2e64153-5bec-4fb1-8e32-7bff750c6539
incomplete
Logging framework exist for the repository which meets the standards defined in Developer Guide

4128
7322fb45-2093-4df7-8bee-2eae5ce114b5
incomplete
Audit Logs are created in separate config file and processed through Fluent bit Configuration

4129
d9a23ef8-4f4a-453f-8abd-d8d773070fa7
incomplete
Logging Framework will be introduced. Stories are created in Rally.

4130
49c18ee8-a8dd-4e64-9063-69999696f2a6
incomplete
New log files are introduced

4131
135cb4f9-661f-49e7-a9f7-c50545523cac
incomplete
Rally Stories are created to process these Log files through Fluent bit Configuration.

</details>

**DETAILS**

Add details based on the selection above

### **3.6 ** **Monitoring** ** & Telemetry**

Describe any feature specific Monitoring & Telemetry requirements. What are the options available to monitor Application health?

### **3.7 ** **Internationalization**

Please describe how this feature will satisfy internationalization requirements. Please refer to the Internationalization guidelines in the developers guide for more details.

### **3.8 UI Component Considerations**

This section covers UI related design aspects.

#### **3.8.1 ** **Accessibility**

If applicable please describe how this feature will satisfy accessibility requirements. Please refer to the accessibility guidelines in the developers guide for more details.

**SELECTION**

<details>
<summary>Expand Details</summary>

4132
6b80ea33-4112-42d9-903b-2906db3faf28
incomplete
Review Selection

4133
5c080dcb-7f47-4dc5-ad19-937ede6dcf03
incomplete
Feature doesn't have an impact on accessibility Requirements

4134
b3f30ca9-af5c-4fb1-b1e6-9b458e70ed89
incomplete
Brief Justification has been added

4135
92eaf341-cb7f-4be3-96c9-98a04f4dd5f0
incomplete
Feature has an impact on accessibility Requirements

4136
91277e42-ea57-45c9-a948-293ea4af4c99
incomplete
Provide text alternatives for any non-text content (images, input labels, frames)

4137
1a2d194e-cfab-4b7f-887a-d745936ff884
incomplete
The reading and navigation order (determined by code order) is logical and intuitive.

4138
e4bb6df6-5845-4f73-9a30-f8ab4dba5d0c
incomplete
Ensure programmatic events are triggered by all UI activities

4139
9b18905f-cad6-40e6-aa58-eaec49989def
incomplete
Ensure all UI correctly scales by any DPI setting and orientation (responsive design)

4140
5fd2fb9e-7597-4a78-83ca-d8c7e0dcb442
incomplete
Provide keyboard interface for all UI elements and show the keyboard focus

4141
db240396-eb10-419b-af03-e9666c50b568
incomplete
Ensure all the text elements in the UI have a contrast ratio of at least 3:1

4142
e847de91-8c4f-4334-a67f-62c193953274
incomplete
Provide users enough time to read and use content (notifications, carousels can be stopped)

4143
4a7d748b-8aea-46b9-a475-148f13567f9c
incomplete
Do not design content in a way that is known to cause seizures or physical reactions (flashing elements).

</details>

**DETAILS**

Add details based on the selection above

#### 3.8.2 MicroStrategy Application Feature

Please evaluate the following considerations that might impact the Application feature.

**SELECTION**

<details>
<summary>Expand Details</summary>

4144
e65aba95-bb6d-4fe9-b964-e5f6d1d7c912
incomplete
Review Application Components Control

4145
ce5fd02e-9cc4-46a2-b73d-ff0bc680af9e
incomplete
The feature has new UI components need to be show / hide controlled in application

4146
0e5e656b-d2df-4a74-bd2b-921dd84257ce
incomplete
Use existing application properties to control the new UI components (Check Application Properties Table )

4147
bc2023a4-5074-4771-9488-9fd24062d03b
incomplete
Add new application properties to control the new UI components

4148
b697db29-d069-42db-8360-41b37f8f0045
incomplete
Feature has impact on Library Application Themes (New UI Components added or existing components modified)

4149
3bbef140-7a1e-4208-a179-f9d6451144bf
incomplete
Application Theme should be supported, and details are added.

4150
c16d6e08-0b83-4494-9a5e-01d890a23cb7
incomplete
Application Theme is not required for the new UI Components, and a brief justification is added

4151
2f9a5a34-4d91-4b63-8d2c-6ecc08909268
incomplete
Other Case and a brief justification is added

</details>

**DETAILS**

Add details based on the selection above

#### 3.8.3 Embedding SDK Impacts

Describe the impacts to the Embedding SDK. Any updates the Embedding SDK group should be aware of?

**SELECTION**

<details>
<summary>Expand Details</summary>

4152
9e32208f-b973-493a-9705-2afa8b3f8202
incomplete
Review Selection

4153
88cec86c-d850-45a1-8d68-b201fda3f97e
incomplete
The feature doesn't introduce any change that may affect the OOTB MicroStrategy Library

4154
fd12697c-56c0-4258-8dc4-a2364304725f
incomplete
The feature introduces changes that may affect the OOTB MicroStrategy Library

4155
7e03c4f1-fa43-4d3e-89c7-c079e0133e2b
incomplete
CORS constraints cases are considered.

4156
7a9267f4-bfb2-41ee-a96f-0e616ddf4823
incomplete
CSS names and data keys are designed to avoid conflicts.

4157
5a76320c-3459-4757-adf4-39e90c70a244
incomplete
The new UI layout supports responsive design and can be used as a module that embedded in non-web/library containers.

4158
012e830d-a126-444b-9a68-9319870b5586
incomplete
Component logic doesn't consume new global variables or overwriting common Javascript APIs .

4159
715f5dc0-9541-4ece-9627-c8b1e513387d
incomplete
The trigger time points of the critical Library Redux actions are unchanged

</details>

**DETAILS**

Add details based on the selection above

#### 3.8.4 Pendo

Considering Pendo for frontend features

### **3.9 ** **Compatibility**

Are there any compatibility concerns or requirement with previous versions or features?

### **3.10 Feature Flag**

If applicable, provide information about how the feature will be enabled/disabled. Especially when the feature or related features are developed in multiple stages.

**SELECTION**

<details>
<summary>Expand Details</summary>

4160
00d69e3c-2c13-4ae7-9b3e-c111b7ffee65
incomplete
Review Selection

4161
48320c9f-0254-4424-9858-8e77d3e511c4
incomplete
Feature flag has been introduced based on Deployment Type

4162
bf21ee11-b3aa-4fa8-8a7b-37011c8d1fb0
incomplete
Server side defaults Configuration based on Deployment Type

4163
37a58d01-3f3a-46aa-abfe-ff3ac93a84fe
incomplete
Details have been added to explain Logic, Defaults etc.

4164
46c8372e-fc01-491e-9a18-1a0f81324bac
incomplete
Client (Ex. Workstation) side defaults configuration at Run Time based on Deployment Type Reported by Server(Note: Should be avoided unless absolutely necessary)

4165
cbb9488c-4b66-4928-933f-9ef6df241abc
incomplete
Justification has been documented

4166
47e8a17c-7c5d-4bc4-a275-4f7c964faed1
incomplete
Feature Flag has been introduced based on MicroStrategy Version (Note: Should be avoided unless absolutely necessary)

4167
8540fb33-9056-414f-9740-7335913b1bc9
incomplete
Details have been added to explain Logic, Defaults, and deprecation etc.

4168
df08a352-b8b9-4a6f-825e-b1c32d2c0260
incomplete
Feature flag has been introduced to control end user visibility based on Configuration changes

4169
e87757a2-0f3f-4d28-b0bb-6ad5315040fe
incomplete
Client (Ex. Workstation) specific feature flag to hide/show functionality

4170
f20df457-c7da-4ebf-9e2c-49e496f376e1
incomplete
Feature flag isn't required

4171
d64f0c48-4f50-49e0-8700-a7cbd49ce0ee
incomplete
Review Feature Flag Storage

4172
d8bf506c-9988-459a-a019-d6d11aff30fd
incomplete
Config File

4173
899e93cc-7dd4-4c6e-ae87-40df1a27a92a
incomplete
Database

4174
89656c54-9114-4d28-a444-2f61c3c2afcf
incomplete
NA

</details>
**DETAILS**

Add details based on the selection above

### **3.11 Administration and Configuration**

Does the feature require any new administrative settings? If so describe what they are, how they would work and where the settings are stored. If the customer should be able to restrict who can modify these settings describe how this restriction should be enforced (e.g. require certain access rights on certain objects etc.)

**SELECTION**

<details>
<summary>Expand Details</summary>

4175
4c44953d-354c-4c86-833d-c91731d5f4a9
incomplete
Review Selection

4176
0a3279f0-0e2d-4fcd-bf8c-8f4bea10e730
incomplete
Feature doesn't introduce administrative settings

4177
5e883aea-cf8e-48e0-9e28-533f1fc8e706
incomplete
Feature introduces administrative settings

4178
2aaa520a-28db-4d86-b048-15f48885438d
incomplete
Settings can be modified by Platform administrators only through Configuration changes during deployment

4179
1510d5f9-859c-4f1e-9094-8a036c4af390
incomplete
Settings can be modified through UI / APIs by Admins or other Users

4180
dd7dc76b-ec43-48a8-bdf1-e72372ae4fcb
incomplete
Details have been added to include File Location, Privileges , defaults etc.

4181
9cb220f9-a1f6-4e9b-8ee9-6108bc734237
incomplete
Review Application Downtime Selection

4182
e73c3724-71ab-402f-96d2-e89b7c5d7121
incomplete
Some/All Changes require Restart

4183
5d8936c9-5957-45d9-915b-91c56f337396
incomplete
All Changes are dynamically applied

</details>

**DETAILS**

Add details based on the selection above

### **3.12 CI / CD (Continuous Integration & Continuous Deployment) & DevSecOps**

Describe impacts to CI/CD Process. Are there any changes in Container build or Installer build process? Any updates devOps should be aware of?

**SELECTION**

<details>
<summary>Expand Details</summary>

**Are you adding new Service/Repository?**

4184
16bb0def-57a5-482e-b74c-6d531befa412
incomplete
No

4185
c716857c-0e7b-48b7-914b-ebed3f5aae27
incomplete
Yes

4186
65003e03-32b1-4b3e-a283-ebf2d57d24ec
incomplete
Feature doesn't require adding new GitHub Repository

4187
a52b57ed-cbb0-454f-a411-01fe0000f46a
incomplete
Feature requires adding new GitHub repository(s)

4188
73627d73-b6bc-46dd-b1d7-adbd7473c98e
incomplete
Rally Stories are created to setup CI Pipeline

4189
c8bd4e52-3b9b-4eb5-9a0f-ad1f4f736010
incomplete
Repository follows standard readme template

4190
0d3e6569-4cdc-40d3-a105-20980c21a8f2
incomplete
Rally Stories are created for Security Tools Integration (SonarQube, Veracode, CheckMarx, BlackDuck, Prisma)

4191
2e57218c-96c2-4df7-82e8-10a53de96801
incomplete
Feature requires adding new Service/ MicroService (ex. Database , Cache, API service etc. Includes both Container or Non-Container)

4192
931cd30f-2791-4613-9a99-383d458f1825
incomplete
Details are added for Deployment/Installation

4193
7dbf268b-5222-4dec-9bbb-3d4e84005ad2
incomplete
Details are added for HA (High Availability) and Scalability requirements

**Are there any Configuration Changes?**

4194
4fbb5a58-2d1c-4f29-8f4a-ac208cf407f6
incomplete
No new configurations are being added

4195
fae44e21-5304-47c9-ba97-f4eef5c509a9
incomplete
Existing Configuration settings are modified

4196
1fd0e578-e9ec-4e7b-aa2c-c2e1cb9e8721
incomplete
Details are added Backup/Restore/Upgrade

4197
f865b09b-af5f-4d9b-accf-79d827d76368
incomplete
Details are added for Compatibility via Migration of existing settings

4198
fa5a4ff3-ec59-498a-ab8d-0387143b5397
incomplete
New Configuration settings are added in existing Configuration files

4199
21f23e3c-8c7f-457b-bd7e-eb9d4fc9d24f
incomplete
Provide details of Location of the file

4200
a0ba3279-afa1-4e37-b7ee-9a1677233cdb
incomplete
Details for Backup/Restore/Upgrade (ex. MSTRBak, On-Prem Install)

4201
99d3fb0a-e1e1-40e5-87c4-eab555e07997
incomplete
New Configuration file is added

4202
3ecc6270-0e1e-4e10-aa13-b6d929eea4e7
incomplete
Installation/Deployment tasks are created for Backup/Restore/Upgrade of Configuration

4203
7e94d33f-41d5-4628-aebc-1f26686c3a16
incomplete
Add Details for Backup/Restore/Upgrade (ex. MSTRBak, On-Prem Install)

</details>

**DETAILS**

Add details based on the selection above

| **Deployment Type** | **In Scope (Yes/No) ** | **Configuration Changes** | **Build Instructions** | **Deployment/Installation Instructions** |
| --- | --- | --- | --- | --- |
| MCG - (MicroStrategy Cloud for Government) - **Container** | | | | |
| MCE (MicroStrategy Cloud Environment) - **VM based** | | | | |
| MCP (MicroStrategy Cloud Platform) w/ **Container ** | | | | |
| MCP (MicroStrategy Cloud Platform) - **VM Based** | | | | |
| MEP (MicroStrategy Enterprise Platform) | | | | |
| VMWare w/**Container** (Internal Testing) | | | | |

### **3.13 Compliance**

#### 3.13.1 FEDRAMP Compliance Summary

If you answer Yes to any questions, apart from your group/division architect, Platforms Division Architect approval is also required

| **Questions** | **Response (Yes/No)** | **Description** |
| --- | --- | --- |
| Does this feature introduce any new Containers? | | If Yes, additional areas to cover in this design: (Note that OSCAR Approval is required regardless of FedRAMP impact or not) Base Image usage Container Scanning Result & Integration Automation with Prisma |
| Does this feature requires handling of sensitive data? (ex. Credentials, Tokens ) Does this feature use encryption? | | If Yes, provide details on Data-in-Transit encryption Data-at-rest encryption FIPS 140-2 compliance Encryption algorithm & Library used Ensure Audit logs are collected through Fluentbit side car containers Ensure data is masked/removed from Logging FedRAMP has very strict requirement on using only FIPS 140-2 approved modules. |
**DETAILS**

Add details based on the selection above

### **3.14 New Container/Service 🔗 ** **Best Practices**

If you are adding new Container/Service, it needs to meet MicroStrategy Developer Guide to ensure minimal framework requirements are met

***SELECTION***

<details>
<summary>Expand Details</summary>

4204
d8afda35-772e-47b0-ad78-eedc30e4d293
incomplete
*No New Container/Services are being introduced*

4205
9df13c12-375a-42b0-b327-b360a09bd45a
incomplete
*New Container/Service will be introduced, and Delivery Units (User Stories) are created to ensure following conditions are met*

4206
3ee56493-0829-48d9-b233-b4fbd80d62bf
incomplete
*Container uses approved base Image (UBI8-minimal)*

4207
a8f64c6d-22f5-4446-a54c-90be9204a97e
incomplete
*Service exposes health check API endpoint*

4208
a2d055e1-d191-4fb5-a7f9-49939e01013e
incomplete
*Readiness & Liveness probe are configured for Container*

4209
a8f2f048-0fcd-4819-8f39-0cfd5aeaf385
incomplete
*Application logs are collected through fluent-bit side car container and sent to appropriate destination based on deployment type*

4210
ff29f057-7550-4d59-8e24-9c4f4afbcaf3
incomplete
*Audit Logs are created and collected through fluent-bit side car container and sent to appropriate destination based on deployment type*

4211
3627999a-cba3-4186-94f5-9e57d742bfac
incomplete
*Service supports Horizontal Scaling*

4212
f97e0e8c-9eac-4bb2-802d-979528b4eae9
incomplete
*Service is stateless*

</details>

**DETAILS**

Add details based on the selection above

### **3.15 Infrastructure Cost**

Does the feature introduce a new component or external dependencies (ex. Managed Cloud Services), which may have impact on Infrastructure Cost?

- Ex. New Database or Storage needs to be added (ex. Managed Postgres Service from Cloud, Object Storage etc.) which would add to the infrastructure Cost. Describe the Cost impact.
- Ex. New Test Automation which requires additional Machines (VRA or Cloud) to be deployed. Explain how do you mitigate the cost - Running Per Commit vs Daily vs Weekly , Automating deletion etc. Prioritize VRA over Cloud for Test Automation where feasible/applicable.

## 4. Testing

Work with the SET transversal on the end-to-end test plan and provide a link to the test plan they create. You should also summarize the expectations for overall automated test coverage of this feature. here.

### 4.1 Unit Testing

Please describe how unit tests will be performed for this feature. If the code was designed to be unit testable then you MUST build automated tests and integrate them with CI. If data is required to test the feature, please describe the strategy for mocking the data.

<details>
<summary>Expand Details</summary>

***SELECTION***

4213
a7927fc6-571f-4aab-a7cc-8d2e0a799a9a
incomplete
Code Repository has Unit Test Framework

4214
9897bba3-86ef-4035-87ad-ca5448fce4af
incomplete
New Unit Tests will be added

4215
7e92d815-bab3-4789-bb82-a5f546877e29
incomplete
Repository currently doesn't have Unit Test Framework

4216
52eeec36-6d61-452e-9fad-e3c30674b706
incomplete
Rally Story has been created for adding new Unit Test Framework

</details>

**DETAILS**

*<add details based on the selection above>*

### 4.2 Integration Testing

If applicable, please describe how integration testing will be performed for this feature. For example, if this feature provides a REST API, how will you ensure breaking changes are not introduced into the API. Integration tests should be automated and integrated into CI.

<details>
<summary>Expand Details</summary>

***SELECTION***

4217
edc6cff1-a621-4a18-bb5c-1e8b898bd255
incomplete
Integration Tests are done manually

4218
4f67479f-07c6-4b29-b94a-257a535ec4dd
incomplete
Automated Integration test framework exists

4219
fe04cbf5-7aa0-46fa-b337-a5be6f097329
incomplete
Rally Stories are created to add new test cases

</details>

**DETAILS**

*<add details based on the selection above>*

### 4.3 Testing Error Handling

Please describe how errors will be triggered and tested. Describe how triggering and validating error handling will be automated and integrated into CI.

***SELECTION***

<details>
<summary>Expand Details</summary>

4220
9c301577-51ed-47dc-a30c-1ec29c6b9ea7
incomplete
Code introduces new APIs or changes to existing APIs

4221
e18222cc-6984-4cb1-b442-6f2700b1ce02
incomplete
Error handling cases have been documented in the API details section above with details on 4XX or 5XX Response codes

4222
045a611b-cc56-4a42-9208-71aaba89c5e8
incomplete
Rally items are created to add test cases for Error scenarios

4223
addfc24e-4e6a-4ec6-a37e-eac12e57bf05
incomplete
Error Related to Incorrect Configurations settings have been documented

</details>

**DETAILS**

*<add details based on the selection above>*

## 5. Discussion

List important design decisions: including choice of technology stack, partition of functions among modules and classes, data model design, design patterns, etc.

### 5.1 Design Decisions

Alternatives, Trade-off, Drawbacks, Assumptions, Limitations, Corner cases, Design Patterns, UX, selection of algorithms when significant etc.

### 5.2 Technology Choice

Standard, Framework, Advantages and disadvantages

### 5.3 3rd Party Libraries, Software and tools

List the 3rd Party libraries and/or software being used to develop this feature. If the libraries and tools are not already used in the platform, please follow the process describe in the developer guide for introducing new 3rd party software to the platform.

Ensure that OSCAR (Open Source Component Approval Request) process is followed for any 3rd party Library / Container introduced. The requirements are applicable for not just the libraries shipped in the product, but it's also required for libraries used in development process (it would be lightweight approval process in that case) as a vulnerability could be applicable for CI process too

For More details, please review *OSCAR (Open Source Component Approval Request) process*

***SELECTION***

<details>
<summary>Expand Details</summary>

4224
474d26bd-f2e7-4a06-bde0-3869ed9b86df
incomplete
Review Selection

4225
3f976066-eac8-4ddf-be3f-1d733edaa017
incomplete
No 3rd Party Libraries / Services to be added/modified

4226
9dbe8f74-9387-4891-be6c-0ac06fb15791
incomplete
New 3rd Party Libraries/ Services will be added/modified

4227
603ea447-c990-40d8-8241-daeb149b8b7f
incomplete
Rally Story created for OSCAR Creation/modification

</details>

**DETAILS**

Add details based on the selection above

### 5.4 Frequently Asked Questions

This is a place to put down anything else that seems to be relevant but which does not fit in the rest of the design.

## 6. Self-review Check-list for Design Author

***SELECTION***

4228
95c2950d-6472-479a-820f-63a4b9536591
incomplete
Functional design meets the UX requirements

4229
bde2ca31-3b1e-4b29-9161-70b91e1ce5c4
incomplete
Non-Functional Requirements have been adequately provided

4230
3b3b803a-9033-40ed-bb31-85856871b46e
incomplete
Design has been moved to PD2 in Rally and SE leads/Architects and Product Owners have been notified for further review

