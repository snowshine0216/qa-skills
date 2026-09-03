# Confluence Design: BCFR-4963

Source: <ATLASSIAN_URL_1>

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
<GUID_1>
incomplete
Review Data at Rest

4094
<GUID_2>
incomplete
Feature doesn't change/impact Security of Data at Rest as No changes/introduction of sensitive data or configuration

4095
<GUID_3>
incomplete
Feature impacts Security of Data at Rest

4096
<GUID_4>
incomplete
Details have been provided explaining how Data is Stored Securely (ex. Encryption)

4097
<GUID_5>
incomplete
Sensitive Data is being stored in DB

4098
<GUID_6>
incomplete
Sensitive Data is being stored in FileSystem (ex. New Config file , or additional configurations data added to existing Config file)

4099
<GUID_7>
incomplete
Sensitive Data is being stored on Client (Browser / Mobile / Workstation etc.) File Systems / Local Storage

4100
<GUID_8>
incomplete
Data Access controlled through Privileges

4101
<GUID_9>
incomplete
Review Data in Transit

4102
<GUID_10>
incomplete
Feature doesn't change/impact Security of Data in Transit (This is not normal)

4103
<GUID_11>
incomplete
Feature impacts Security of Data in Transit

4104
<GUID_12>
incomplete
New Services (MicroServices) or Backend Jobs are Introduced

4105
<GUID_13>
incomplete
New APIs are Introduced , or New Code is being introduced which processes User Supplied Data

4106
<GUID_14>
incomplete
Security best practices are being applied (Data Validation, Encoding, etc. ) and described in API Section or in the details below

4107
<GUID_15>
incomplete
Changes in Client Tools/Components which calls External services

4108
<GUID_16>
incomplete
Security best practices are being applied (Data Validation, Encoding, etc. ) and described in API Section or in the details below

4109
<GUID_17>
incomplete
Review Input Data Validation and Output Data Sanitization

4110
<GUID_18>
incomplete
Review Authentication

4111
<GUID_19>
incomplete
Feature introduces APIs which are publicly accessible without requiring authentication (This is not normal)

4112
<GUID_20>
incomplete
Feature APIs requires User Authentication

4113
<GUID_21>
incomplete
New MicroService has been introduced

4114
<GUID_22>
incomplete
Service to Service Authentication details have been provided

4115
<GUID_23>
incomplete
Database Service / Connection has been introduced

4116
<GUID_24>
incomplete
Database access follows Principle of Least Privileges, and details have been documented

4117
<GUID_25>
incomplete
Encryption details for the DB connection has been provided, and connection will be encrypted (TLS) by default

4118
<GUID_26>
incomplete
Review Authorization

4119
<GUID_27>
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
<GUID_28>
incomplete
Review Scalability

4121
<GUID_29>
incomplete
Synchronous vs Asynchronous execution details has been documented

4122
<GUID_30>
incomplete
Horizontal Scaling is supported

4123
<GUID_31>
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
<GUID_32>
incomplete
Review Performance Criteria

4125
<GUID_33>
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
<GUID_34>
incomplete
Review Selection

4127
<GUID_35>
incomplete
Logging framework exist for the repository which meets the standards defined in Developer Guide

4128
<GUID_36>
incomplete
Audit Logs are created in separate config file and processed through Fluent bit Configuration

4129
<GUID_37>
incomplete
Logging Framework will be introduced. Stories are created in Rally.

4130
<GUID_38>
incomplete
New log files are introduced

4131
<GUID_39>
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
<GUID_40>
incomplete
Review Selection

4133
<GUID_41>
incomplete
Feature doesn't have an impact on accessibility Requirements

4134
<GUID_42>
incomplete
Brief Justification has been added

4135
<GUID_43>
incomplete
Feature has an impact on accessibility Requirements

4136
<GUID_44>
incomplete
Provide text alternatives for any non-text content (images, input labels, frames)

4137
<GUID_45>
incomplete
The reading and navigation order (determined by code order) is logical and intuitive.

4138
<GUID_46>
incomplete
Ensure programmatic events are triggered by all UI activities

4139
<GUID_47>
incomplete
Ensure all UI correctly scales by any DPI setting and orientation (responsive design)

4140
<GUID_48>
incomplete
Provide keyboard interface for all UI elements and show the keyboard focus

4141
<GUID_49>
incomplete
Ensure all the text elements in the UI have a contrast ratio of at least 3:1

4142
<GUID_50>
incomplete
Provide users enough time to read and use content (notifications, carousels can be stopped)

4143
<GUID_51>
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
<GUID_52>
incomplete
Review Application Components Control

4145
<GUID_53>
incomplete
The feature has new UI components need to be show / hide controlled in application

4146
<GUID_54>
incomplete
Use existing application properties to control the new UI components (Check Application Properties Table )

4147
<GUID_55>
incomplete
Add new application properties to control the new UI components

4148
<GUID_56>
incomplete
Feature has impact on Library Application Themes (New UI Components added or existing components modified)

4149
<GUID_57>
incomplete
Application Theme should be supported, and details are added.

4150
<GUID_58>
incomplete
Application Theme is not required for the new UI Components, and a brief justification is added

4151
<GUID_59>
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
<GUID_60>
incomplete
Review Selection

4153
<GUID_61>
incomplete
The feature doesn't introduce any change that may affect the OOTB MicroStrategy Library

4154
<GUID_62>
incomplete
The feature introduces changes that may affect the OOTB MicroStrategy Library

4155
<GUID_63>
incomplete
CORS constraints cases are considered.

4156
<GUID_64>
incomplete
CSS names and data keys are designed to avoid conflicts.

4157
<GUID_65>
incomplete
The new UI layout supports responsive design and can be used as a module that embedded in non-web/library containers.

4158
<GUID_66>
incomplete
Component logic doesn't consume new global variables or overwriting common Javascript APIs .

4159
<GUID_67>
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
<GUID_68>
incomplete
Review Selection

4161
<GUID_69>
incomplete
Feature flag has been introduced based on Deployment Type

4162
<GUID_70>
incomplete
Server side defaults Configuration based on Deployment Type

4163
<GUID_71>
incomplete
Details have been added to explain Logic, Defaults etc.

4164
<GUID_72>
incomplete
Client (Ex. Workstation) side defaults configuration at Run Time based on Deployment Type Reported by Server(Note: Should be avoided unless absolutely necessary)

4165
<GUID_73>
incomplete
Justification has been documented

4166
<GUID_74>
incomplete
Feature Flag has been introduced based on MicroStrategy Version (Note: Should be avoided unless absolutely necessary)

4167
<GUID_75>
incomplete
Details have been added to explain Logic, Defaults, and deprecation etc.

4168
<GUID_76>
incomplete
Feature flag has been introduced to control end user visibility based on Configuration changes

4169
<GUID_77>
incomplete
Client (Ex. Workstation) specific feature flag to hide/show functionality

4170
<GUID_78>
incomplete
Feature flag isn't required

4171
<GUID_79>
incomplete
Review Feature Flag Storage

4172
<GUID_80>
incomplete
Config File

4173
<GUID_81>
incomplete
Database

4174
<GUID_82>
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
<GUID_83>
incomplete
Review Selection

4176
<GUID_84>
incomplete
Feature doesn't introduce administrative settings

4177
<GUID_85>
incomplete
Feature introduces administrative settings

4178
<GUID_86>
incomplete
Settings can be modified by Platform administrators only through Configuration changes during deployment

4179
<GUID_87>
incomplete
Settings can be modified through UI / APIs by Admins or other Users

4180
<GUID_88>
incomplete
Details have been added to include File Location, Privileges , defaults etc.

4181
<GUID_89>
incomplete
Review Application Downtime Selection

4182
<GUID_90>
incomplete
Some/All Changes require Restart

4183
<GUID_91>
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
<GUID_92>
incomplete
No

4185
<GUID_93>
incomplete
Yes

4186
<GUID_94>
incomplete
Feature doesn't require adding new GitHub Repository

4187
<GUID_95>
incomplete
Feature requires adding new GitHub repository(s)

4188
<GUID_96>
incomplete
Rally Stories are created to setup CI Pipeline

4189
<GUID_97>
incomplete
Repository follows standard readme template

4190
<GUID_98>
incomplete
Rally Stories are created for Security Tools Integration (SonarQube, Veracode, CheckMarx, BlackDuck, Prisma)

4191
<GUID_99>
incomplete
Feature requires adding new Service/ MicroService (ex. Database , Cache, API service etc. Includes both Container or Non-Container)

4192
<GUID_100>
incomplete
Details are added for Deployment/Installation

4193
<GUID_101>
incomplete
Details are added for HA (High Availability) and Scalability requirements

**Are there any Configuration Changes?**

4194
<GUID_102>
incomplete
No new configurations are being added

4195
<GUID_103>
incomplete
Existing Configuration settings are modified

4196
<GUID_104>
incomplete
Details are added Backup/Restore/Upgrade

4197
<GUID_105>
incomplete
Details are added for Compatibility via Migration of existing settings

4198
<GUID_106>
incomplete
New Configuration settings are added in existing Configuration files

4199
<GUID_107>
incomplete
Provide details of Location of the file

4200
<GUID_108>
incomplete
Details for Backup/Restore/Upgrade (ex. MSTRBak, On-Prem Install)

4201
<GUID_109>
incomplete
New Configuration file is added

4202
<GUID_110>
incomplete
Installation/Deployment tasks are created for Backup/Restore/Upgrade of Configuration

4203
<GUID_111>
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
<GUID_112>
incomplete
*No New Container/Services are being introduced*

4205
<GUID_113>
incomplete
*New Container/Service will be introduced, and Delivery Units (User Stories) are created to ensure following conditions are met*

4206
<GUID_114>
incomplete
*Container uses approved base Image (UBI8-minimal)*

4207
<GUID_115>
incomplete
*Service exposes health check API endpoint*

4208
<GUID_116>
incomplete
*Readiness & Liveness probe are configured for Container*

4209
<GUID_117>
incomplete
*Application logs are collected through fluent-bit side car container and sent to appropriate destination based on deployment type*

4210
<GUID_118>
incomplete
*Audit Logs are created and collected through fluent-bit side car container and sent to appropriate destination based on deployment type*

4211
<GUID_119>
incomplete
*Service supports Horizontal Scaling*

4212
<GUID_120>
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
<GUID_121>
incomplete
Code Repository has Unit Test Framework

4214
<GUID_122>
incomplete
New Unit Tests will be added

4215
<GUID_123>
incomplete
Repository currently doesn't have Unit Test Framework

4216
<GUID_124>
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
<GUID_125>
incomplete
Integration Tests are done manually

4218
<GUID_126>
incomplete
Automated Integration test framework exists

4219
<GUID_127>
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
<GUID_128>
incomplete
Code introduces new APIs or changes to existing APIs

4221
<GUID_129>
incomplete
Error handling cases have been documented in the API details section above with details on 4XX or 5XX Response codes

4222
<GUID_130>
incomplete
Rally items are created to add test cases for Error scenarios

4223
<GUID_131>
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
<GUID_132>
incomplete
Review Selection

4225
<GUID_133>
incomplete
No 3rd Party Libraries / Services to be added/modified

4226
<GUID_134>
incomplete
New 3rd Party Libraries/ Services will be added/modified

4227
<GUID_135>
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
<GUID_136>
incomplete
Functional design meets the UX requirements

4229
<GUID_137>
incomplete
Non-Functional Requirements have been adequately provided

4230
<GUID_138>
incomplete
Design has been moved to PD2 in Rally and SE leads/Architects and Product Owners have been notified for further review

