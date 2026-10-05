/*
 * Copyright The Cryostat Authors.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { RecordingReplace } from '@app/CreateRecording/types';
import { HeapDumpAnalysisResult } from '@app/Diagnostics/Analysis/HeapDumps/types';
import { AlertVariant } from '@patternfly/react-core';
import _ from 'lodash';
import { Observable } from 'rxjs';
import {
  AnalysisResult as GqlAnalysisResult,
  Evaluation as GqlEvaluation,
  Report as GqlReport,
  Suggestion as GqlSuggestion,
} from 'src/schema/graphql.types';
import { components, paths } from 'src/schema/openapi.types';

export type ApiVersion = 'unversioned' | 'v5' | 'beta';

// ======================================
// Common Resources
// ======================================

export type BuildInfo = components['schemas']['BuildInfo'];

export type KeyValue = components['schemas']['KeyValue'];

export const isKeyValue = (o: any): o is KeyValue => {
  return typeof o === 'object' && _.isEqual(new Set(['key', 'value']), new Set(Object.getOwnPropertyNames(o)));
};

export const keyValueToString = (kv: KeyValue): string => {
  return `${kv.key}=${kv.value}`;
};

export type Metadata = components['schemas']['Metadata'];

export type TargetMetadata = Metadata & {
  annotations: components['schemas']['Annotations'];
};

export function isTargetMetadata(metadata: Metadata | TargetMetadata): metadata is TargetMetadata {
  return (metadata as TargetMetadata).annotations !== undefined;
}

// Cryostat emits labels and annotations as KeyValue arrays in responses, but accepts them in request
// bodies as plain string-to-string maps.
export type MetadataBody = components['schemas']['MetadataBody'];

export type MetadataRequest = components['schemas']['MetadataRequest'];

export type AnnotationsRequest = components['schemas']['AnnotationsRequest'];

export type TargetMetadataRequest = MetadataRequest & {
  annotations: AnnotationsRequest;
};

export type SimpleResponse = Pick<Response, 'ok' | 'status'>;

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface XMLHttpResponse {
  body: unknown;
  headers: object;
  respType: XMLHttpRequestResponseType;
  status: number;
  statusText: string;
  ok: boolean;
  text: () => Promise<string>;
}

export interface XMLHttpRequestConfig {
  body?: XMLHttpRequestBodyInit;
  headers: object;
  method: string;
  listeners?: {
    onUploadProgress?: (e: ProgressEvent) => void;
  };
  abortSignal?: Observable<void>;
}

export class HttpError extends Error {
  readonly httpResponse: Response;

  constructor(httpResponse: Response) {
    super(httpResponse.statusText);
    this.httpResponse = httpResponse;
  }
}

export class XMLHttpError extends Error {
  readonly xmlHttpResponse: XMLHttpResponse;

  constructor(xmlHttpResponse: XMLHttpResponse) {
    super(xmlHttpResponse.statusText);
    this.xmlHttpResponse = xmlHttpResponse;
  }
}

export type TargetReference = Omit<Target, 'agent' | 'jvmId' | 'labels' | 'annotations'>;

// The non-credential subset of the schema's target-creation request body
// (components['schemas']['TargetStub']); credentials are submitted separately by ApiService#createTarget.
export type TargetCreateRequest = Pick<components['schemas']['TargetStub'], 'alias' | 'connectUrl'>;

export type TargetStub = components['schemas']['TargetStub'];

export type MatchExpressionTestRequest = components['schemas']['RequestData'];

export type MatchedExpression = components['schemas']['MatchedExpression'];

// ======================================
// Health Resources
// ======================================
export interface Services {
  dashboard: ExternalService;
  datasource: InternalService;
  reports: InternalService;
}

export interface InternalService {
  configured: boolean;
  available: boolean;
}

export interface ExternalService extends InternalService {
  url: string;
}

export interface HealthGetResponse {
  cryostatVersion: string;
  build: BuildInfo;
  services: Services;
}

// ======================================
// Auth Resources
// ======================================

// ======================================
// MBean metric resources
// ======================================
export interface MemoryUtilization {
  init: number;
  used: number;
  committed: number;
  max: number;
}

export interface MBeanMetrics {
  thread?: {
    threadCount?: number;
    daemonThreadCount?: number;
  };
  os?: {
    name?: string;
    arch?: string;
    availableProcessors?: number;
    version?: string;
    systemCpuLoad?: number;
    systemLoadAverage?: number;
    processCpuLoad?: number;
    totalPhysicalMemorySize?: number;
    freePhysicalMemorySize?: number;
    totalSwapSpaceSize?: number;
  };
  memory?: {
    heapMemoryUsage?: MemoryUtilization;
    nonHeapMemoryUsage?: MemoryUtilization;
    heapMemoryUsagePercent?: number;
  };
  runtime?: {
    bootClassPath?: string;
    classPath?: string;
    inputArguments?: string[];
    libraryPath?: string;
    managementSpecVersion?: string;
    name?: string;
    specName?: string;
    specVendor?: string;
    startTime?: number;
    systemProperties?: KeyValue[];
    uptime?: number;
    vmName?: string;
    vmVendor?: string;
    vmVersion?: string;
    bootClassPathSupported?: boolean;
  };
}

export interface MBeanMetricsResponse {
  data: {
    targetNodes: {
      target: {
        mbeanMetrics: MBeanMetrics;
      };
    }[];
  };
}

export interface ThreadDumpsResponse {
  data: {
    targetNodes: {
      target: {
        threadDumps: {
          data: ThreadDump[];
          aggregate: {
            count: number;
          };
        };
      };
    }[];
  };
}

export interface HeapDumpsResponse {
  data: {
    targetNodes: {
      target: {
        heapDumps: {
          data: HeapDump[];
          aggregate: {
            count: number;
          };
        };
      };
    }[];
  };
}

// ======================================
// Recording resources
// ======================================
export type RecordingDirectory = components['schemas']['ArchivedRecordingDirectory'];

export enum RecordingState {
  STOPPED = 'STOPPED',
  STARTING = 'STARTING',
  RUNNING = 'RUNNING',
  STOPPING = 'STOPPING',
}

export const RECORDING_STATES = Object.values(RecordingState);

// The recording-creation request body, as declared inline on the POST
// /api/v4/targets/{targetId}/recordings path (not under components['schemas'], so it's referenced
// via `paths` instead).
type RecordingCreateForm =
  paths['/api/v4/targets/{targetId}/recordings']['post']['requestBody']['content']['application/x-www-form-urlencoded'];

export type AdvancedRecordingOptions = Pick<RecordingCreateForm, 'toDisk' | 'maxSize' | 'maxAge'>;

export interface RecordingAttributes {
  name: string;
  events: NonNullable<RecordingCreateForm['events']>;
  duration?: RecordingCreateForm['duration'];
  archiveOnStop?: RecordingCreateForm['archiveOnStop'];
  replace?: RecordingReplace;
  advancedOptions?: AdvancedRecordingOptions;
  metadata?: Metadata;
  asprofEvents?: string[];
}

export type Recording = Pick<ActiveRecording, 'name' | 'downloadUrl' | 'reportUrl' | 'metadata'>;

export type ThreadDumpDirectory = components['schemas']['ArchivedThreadDumpDirectory'];

export type ThreadDump = components['schemas']['ThreadDump'];

export type StackFrame = components['schemas']['StackFrame'];

export type LockInfo = components['schemas']['LockInfo'];

// A single deadlocked thread's participation in a deadlock cycle.
export type DeadlockedThread = components['schemas']['DeadlockedThread'];

// A detected deadlock cycle; the threads participating in it are in `threads`.
export type DeadlockInfo = components['schemas']['DeadlockInfo'];

export type ThreadInfo = components['schemas']['ThreadInfo'];

export type AnalysisFinding = components['schemas']['ThreadDumpAnalysisResult'];

export type ThreadDumpAnalysisResult = components['schemas']['ThreadDumpAnalysis'];

export interface ArchivedRecording extends Recording {
  jvmId?: string;
  archivedTime: number;
  size: number;
}

export interface ActiveRecording extends Recording {
  id: string;
  state: RecordingState;
  duration: number; // In miliseconds
  startTime: number;
  archiveOnStop: boolean;
  continuous: boolean;
  toDisk: boolean;
  maxSize: number;
  maxAge: number;
  remoteId: number;
}

export interface HeapDumpDirectory {
  jvmId: string;
  heapDumps: HeapDump[];
}

export interface HeapDump {
  downloadUrl: string;
  heapDumpId: string;
  jvmId?: string;
  lastModified?: number;
  size: number;
  metadata?: Metadata;
}

export interface ActiveRecordingsFilterInput {
  name?: string;
  state?: string;
  continuous?: boolean;
  toDisk?: boolean;
  durationMsGreaterThanEqual?: number;
  durationMsLessThanEqual?: number;
  startTimeMsBeforeEqual?: number;
  startTimeMsAfterEqual?: number;
  labels?: string[] | string;
}

export type PermissionResponse = components['schemas']['PermissionResponse'];

export type Permission = components['schemas']['Permission'];

export type Mapping = components['schemas']['MappingResponse'];

/**
 * New target specific archived recording apis now enforce a non-empty target field
 * The placeholder targetId for uploaded (non-target) recordings is "uploads"
 */
export const UPLOADS_SUBDIRECTORY = 'uploads';

export type AggregateReport = GqlReport;

export interface RecordingCountResponse {
  data: {
    targetNodes: {
      target: {
        activeRecordings: {
          aggregate: {
            count: number;
          };
        };
      };
    }[];
  };
}

export interface ThreadDumpCountResponse {
  data: {
    targetNodes: {
      target: {
        threadDumps: {
          aggregate: {
            count: number;
          };
        };
      };
    }[];
  };
}

export interface HeapDumpCountResponse {
  data: {
    targetNodes: {
      target: {
        heapDumps: {
          aggregate: {
            count: number;
          };
        };
      };
    }[];
  };
}

// ======================================
// Credential resources
// ======================================
export interface MatchedCredential {
  id: string;
  matchExpression: string;
  targets: Target[];
}

// ======================================
// Agent-related resources
// ======================================
export type ProbeTemplate = components['schemas']['ProbeTemplateResponse'];

export interface EventProbe {
  id: string;
  name: string;
  clazz: string;
  description: string;
  path: string;
  recordStackTrace: boolean;
  useRethrow: boolean;
  methodName: string;
  methodDescriptor: string;
  location: string;
  returnValue: string;
  parameters: string;
  fields: string;
}

// ======================================
// Rule resources
// ======================================
export interface Rule {
  id?: string;
  name: string;
  description: string;
  matchExpression: string;
  enabled: boolean;
  eventSpecifier: string;
  archivalPeriodSeconds: number;
  initialDelaySeconds: number;
  preservedArchives: number;
  maxAgeSeconds: number;
  maxSizeBytes: number;
  metadata: Metadata;
}

// ======================================
// Smart Triggers Resources
// ======================================
export interface SmartTrigger {
  id: string;
  triggerCondition: string;
  recordingTemplateName: string;
  targetDuration: number;
  state: string;
  simple: boolean;
  timeConditionFirstMet: string;
}

export interface SmartTriggerRequest {
  condition: string;
  duration: number;
  recordingTemplate: string;
}

// ======================================
// Template resources
// ======================================
export type OptionDescriptor = components['schemas']['SerializableOptionDescriptor'];

export type EventType = components['schemas']['SerializableEventTypeInfo'];

export type TemplateType = components['schemas']['TemplateType'];

export type EventTemplate = components['schemas']['Template'];

// ======================================
// Report resources
// ======================================
export const automatedAnalysisRecordingName = 'automated-analysis';

export interface CachedReportValue {
  report: AnalysisResult[];
  timestamp: number;
}

export interface CachedHeapDumpReportValue {
  report: HeapDumpAnalysisResult;
  timestamp: number;
}

export interface ReportRule {
  id: string;
  name: string;
  topic: string;
}

// [topic, { ruleName, score, description, ... }}]
export type CategorizedRuleEvaluations = [string, AnalysisResult[]];

export type GenerationError = Error & {
  status: number;
  messageDetail: Observable<string>;
};

// Sourced from the GraphQL schema, not openapi: these are only ever fetched via the
// AggregateReportsForAllTargets/AggregateReportForTarget GraphQL queries. Only `score` reflects a
// primitive `double` field on the server (io.cryostat.core.reports.InterruptibleReportGenerator);
// every other field is a plain object/String with no non-null guarantee.
export type AnalysisResult = GqlAnalysisResult;

export type Evaluation = GqlEvaluation;

export type Suggestion = GqlSuggestion;

export enum AutomatedAnalysisScore {
  NA_SCORE = -1,
  ORANGE_SCORE_THRESHOLD = 25,
  RED_SCORE_THRESHOLD = 75,
}

// ======================================
// Discovery/Target resources
// ======================================
export interface Target {
  id?: string; // present in responses but we must not include it in requests to create targets
  jvmId?: string; // present in responses, but we do not need to provide it in requests
  agent: boolean;
  connectUrl: string;
  alias: string;
  labels: KeyValue[];
  annotations: {
    cryostat: KeyValue[];
    platform: KeyValue[];
  };
}

export type NullableTarget = Target | undefined;

export enum NodeType {
  // The entire deployment scenario Cryostat finds itself in.
  UNIVERSE = 'Universe',
  // A division of the deployment scenario (i.e. Kubernetes, JDP, Custom Target, CryostatAgent)
  REALM = 'Realm',
  // A plain target JVM, connectable over JMX.
  JVM = 'JVM',
  // A target JVM using the Cryostat Agent, *not* connectable over JMX. Agent instances
  // that do publish a JMX Service URL should publish themselves with the JVM NodeType.
  AGENT = 'CryostatAgent',
  // Custom Target defined via Custom Target creation form.
  CUSTOM_TARGET = 'CustomTarget',
  // Kubernetes platform.
  NAMESPACE = 'Namespace',
  STATEFULSET = 'StatefulSet',
  DAEMONSET = 'DaemonSet',
  DEPLOYMENT = 'Deployment',
  DEPLOYMENTCONFIG = 'DeploymentConfig', // OpenShift specific
  REPLICASET = 'ReplicaSet',
  REPLICATIONCONTROLLER = 'ReplicationController',
  POD = 'Pod',
  ENDPOINT = 'Endpoint',
  // Standalone targets
  TARGET = 'Target',
  NODE = 'Node', // Default/fallback for unknown
}

// The schema's DiscoveryNode models a single flexible type (optional `children` and `target` on the
// same object); the app instead encodes "environment node xor target node" as a discriminated
// union. `children`/`target` are therefore hand-written below, but `name`/`labels` are picked from
// the schema so they can't silently drift from the real wire shape.
type DiscoveryNodeFields = Pick<components['schemas']['DiscoveryNode'], 'name' | 'labels'>;

export interface LineageNode {
  readonly name: DiscoveryNodeFields['name'];
  readonly nodeType: NodeType;
}

interface _AbstractNode extends LineageNode {
  readonly id: string;
  readonly labels: KeyValue[];
}

export interface EnvironmentNode extends _AbstractNode {
  readonly children: (EnvironmentNode | TargetNode)[];
}

export interface TargetNode extends _AbstractNode {
  readonly target: Target;
}

// ======================================
// async-profiler resources
// ======================================

export type AsyncProfile = components['schemas']['AsyncProfile'];

export type AsyncProfilerSession = components['schemas']['StartProfileRequest'];

export type ProfilerStatus = components['schemas']['ProfilerStatus'];

export type AsyncProfilerStatus = components['schemas']['AsyncProfilerStatus'];

// ======================================
// Unified Logging resources
// ======================================

export type UnifiedLoggingStatus = components['schemas']['UnifiedLogStatus'];

// `downloadUrl` and `logId` are null for a live logging session with no archived artifact yet;
// they are only populated when listing or pulling archived logs.
export type UnifiedLog = components['schemas']['UnifiedLog'];

export type UnifiedLogDirectory = components['schemas']['ArchivedUnifiedLogDirectory'];

// ======================================
// Notification resources
// ======================================

export interface NotificationMessage {
  meta: MessageMeta;
  // Should a message be any type? Try T?
  message: any;
}

export interface MessageMeta {
  category: string;
  type: MessageType;
}

export interface MessageType {
  type: string;
  subtype: string;
}

export interface TargetDiscoveryEvent {
  kind: 'LOST' | 'FOUND' | 'MODIFIED';
  serviceRef: Target;
}

export interface Notification {
  hidden?: boolean;
  read?: boolean;
  key?: string;
  title: string;
  message?: string | Error;
  category?: string;
  variant: AlertVariant;
  timestamp?: number;
}

export enum NotificationCategory {
  WsClientActivity = 'WsClientActivity',
  TargetJvmDiscovery = 'TargetJvmDiscovery',
  ActiveRecordingCreated = 'ActiveRecordingCreated',
  ActiveRecordingStopped = 'ActiveRecordingStopped',
  ActiveRecordingSaved = 'ActiveRecordingSaved',
  ActiveRecordingDeleted = 'ActiveRecordingDeleted',
  ArchiveRecordingSuccess = 'ArchiveRecordingSuccess',
  ArchiveRecordingFail = 'ArchiveRecordingFailure',
  ArchivedRecordingCreated = 'ArchivedRecordingCreated',
  ArchivedRecordingDeleted = 'ArchivedRecordingDeleted',
  TemplateUploaded = 'TemplateUploaded',
  TemplateDeleted = 'TemplateDeleted',
  ProbeTemplateUploaded = 'ProbeTemplateUploaded',
  ProbeTemplateDeleted = 'ProbeTemplateDeleted',
  ProbeTemplateApplied = 'ProbeTemplateApplied',
  ProbesRemoved = 'ProbesRemoved',
  RuleCreated = 'RuleCreated',
  RuleUpdated = 'RuleUpdated',
  RuleDeleted = 'RuleDeleted',
  RecordingMetadataUpdated = 'RecordingMetadataUpdated',
  GrafanaUploadSuccess = 'GrafanaUploadSuccess',
  GrafanaUploadFail = 'GrafanaUploadFailure',
  GrafanaConfiguration = 'GrafanaConfiguration', // generated client-side
  LayoutTemplateCreated = 'LayoutTemplateCreated', // generated client-side
  HeapDumpSuccess = 'HeapDumpSuccess',
  HeapDumpUploaded = 'HeapDumpUploaded',
  HeapDumpFailure = 'HeapDumpFailure',
  HeapDumpDeleted = 'HeapDumpDeleted',
  HeapDumpMetadataUpdated = 'HeapDumpMetadataUpdated',
  HeapDumpAnalysisSuccess = 'HeapDumpAnalysisSuccess',
  ThreadDumpSuccess = 'ThreadDumpSuccess',
  ThreadDumpFailure = 'ThreadDumpFailure',
  ThreadDumpDeleted = 'ThreadDumpDeleted',
  ThreadDumpMetadataUpdated = 'ThreadDumpMetadataUpdated',
  TriggerCreated = 'TriggerCreated',
  TriggerDeleted = 'TriggerDeleted',
  CredentialsStored = 'CredentialsStored',
  CredentialsDeleted = 'CredentialsDeleted',
  CredentialsUpdated = 'CredentialsUpdated',
  ExpressionCreated = 'ExpressionCreated',
  ExpressionDeleted = 'ExpressionDeleted',
  ExpressionUpdated = 'ExpressionUpdated',
  ReportSuccess = 'ReportSuccess',
  ReportFail = 'ReportFailure',
  AsyncProfileCreated = 'AsyncProfilerCreated',
  AsyncProfileStopped = 'AsyncProfilerStopped',
  AsyncProfileDeleted = 'AsyncProfilerDeleted',
  UnifiedLogUploaded = 'UnifiedLogUploaded',
  UnifiedLogDeleted = 'UnifiedLogDeleted',
  UnifiedLogMetadataUpdated = 'UnifiedLogMetadataUpdated',
  RecordingSynthesisComplete = 'RecordingSynthesisComplete',
  RecordingSynthesisFailure = 'RecordingSynthesisFailure',
}

export enum CloseStatus {
  LOGGED_OUT = 1000,
  PROTOCOL_FAILURE = 1002,
  INTERNAL_ERROR = 1011,
  UNKNOWN = -1,
}

export interface ReadyState {
  ready: boolean;
  code?: CloseStatus;
}

export interface NotificationMessageMapper {
  title: string;
  body?: (evt: NotificationMessage) => string;
  variant?: AlertVariant;
  hidden?: boolean;
}

// ======================================
// Audit Log Resources
// ======================================

/**
 * Revision information from REVINFO table
 */
export type AuditRevision = components['schemas']['RevisionSummary'];

/**
 * Revision type enum matching Hibernate Envers values
 */
export enum RevisionType {
  /** Entity was added */
  ADD = 0,
  /** Entity was modified */
  MODIFY = 1,
  /** Entity was deleted */
  DELETE = 2,
}

/**
 * Generic audit entity structure
 * All _AUD tables follow this pattern with additional entity-specific fields
 */
export interface AuditEntity {
  /** Entity ID */
  id: string;
  /** Revision number when this change occurred */
  rev: number;
  /** Type of operation (ADD/MODIFY/DELETE) */
  revtype: RevisionType;
  /** Revision number when this entity version ended (optional) */
  revend?: number;
  /** Timestamp when this entity version ended (optional) */
  revend_tstmp?: number;
  /** Additional entity-specific fields */
  [key: string]: any;
}

/**
 * Revision with detailed entity changes
 */
export interface AuditRevisionDetail extends AuditRevision {
  /** Map of entity type name to array of entities changed in this revision */
  entities: {
    [entityType: string]: AuditEntity[];
  };
}

/**
 * Query parameters for audit log search
 */
// The audit revisions query parameters, as declared inline on the GET /api/beta/audit/revisions
// path (not under components['schemas'], so it's referenced via `paths` instead). The schema marks
// startTime/endTime optional since they're plain query params, but this app always supplies them.
type AuditRevisionsQuery = NonNullable<paths['/api/beta/audit/revisions']['get']['parameters']['query']>;

export type AuditQueryParams = Required<Pick<AuditRevisionsQuery, 'startTime' | 'endTime'>> &
  Pick<AuditRevisionsQuery, 'page' | 'pageSize'>;

/**
 * Response from audit revisions query
 */
export interface AuditRevisionsResponse {
  /** Array of revisions matching the query */
  revisions: AuditRevision[];
  /** Total count of revisions (for pagination) */
  totalCount: number;
}

/**
 * Helper function to get human-readable operation name
 */
export const getRevisionTypeName = (revtype: RevisionType): string => {
  switch (revtype) {
    case RevisionType.ADD:
      return 'Add';
    case RevisionType.MODIFY:
      return 'Modify';
    case RevisionType.DELETE:
      return 'Delete';
    default:
      return 'Unknown';
  }
};
