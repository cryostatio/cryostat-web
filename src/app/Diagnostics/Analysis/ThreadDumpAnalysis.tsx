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
import { LoadingView } from '@app/Shared/Components/LoadingView';
import { modalPrefillSetIntent, RootState } from '@app/Shared/Redux/ReduxStore';
import {
  AnalysisFinding,
  DeadlockedThread,
  LockInfo,
  NotificationCategory,
  NullableTarget,
  StackFrame,
  Target,
  ThreadDump,
  ThreadDumpAnalysisResult,
  ThreadInfo,
} from '@app/Shared/Services/api.types';
import { ServiceContext } from '@app/Shared/Services/Services';
import { TargetView } from '@app/TargetView/TargetView';
import { useSort } from '@app/utils/hooks/useSort';
import { useSubscriptions } from '@app/utils/hooks/useSubscriptions';
import { hashCode, sortResources, TableColumn } from '@app/utils/utils';
import {
  Card,
  CardBody,
  CardTitle,
  Content,
  ContentVariants,
  EmptyState,
  Grid,
  GridItem,
} from '@patternfly/react-core';
import { SearchIcon, TopologyIcon } from '@patternfly/react-icons';
import {
  ExpandableRowContent,
  SortByDirection,
  Table,
  TableVariant,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
} from '@patternfly/react-table';
import * as React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import { EMPTY, concatMap, finalize, first, map, of } from 'rxjs';
import { AggregateDataCard } from './AggregateDataCard.tsx';
import { ThreadDumpSelector } from './ThreadDumpSelector';

export interface ThreadDumpAnalysisProps {}

const isSameTarget = (a: NullableTarget, b: NullableTarget): boolean =>
  a?.connectUrl === b?.connectUrl && a?.jvmId === b?.jvmId;

interface ThreadDumpPrefillLocation {
  state: unknown;
  pathname: string;
}

interface ThreadDumpPrefill {
  jvmId?: string;
  threadDumpId?: string;
}

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/**
 * Reads the requested thread dump from the Redux slot of the current route, which is authoritative whenever it
 * exists (an empty slot means the selection was explicitly cleared), and otherwise from router location state.
 */
const readThreadDumpPrefill = (
  location: ThreadDumpPrefillLocation,
  modalPrefill: RootState['modalPrefill'],
): ThreadDumpPrefill => {
  const data = (modalPrefill[location.pathname] ?? location.state) as Record<string, unknown> | null;
  return {
    jvmId: asString(data?.jvmId),
    threadDumpId: asString(data?.threadDumpId),
  };
};

interface ThreadRowData {
  threadInfo: ThreadInfo;
  isExpanded: boolean;
  cellContents: React.ReactNode[];
  children?: React.ReactNode;
}

interface DeadlockRowData {
  deadlockInfo: DeadlockedThread;
  isExpanded: boolean;
  cellContents: React.ReactNode[];
  children?: React.ReactNode;
}

const findingsColumns: TableColumn[] = [
  {
    title: 'Result',
    keyPaths: ['resultName'],
    sortable: true,
  },
  {
    title: 'Explanation',
    keyPaths: ['explanation'],
    sortable: true,
  },
  {
    title: 'Score',
    keyPaths: ['score'],
    sortable: true,
  },
];

const threadColumns: TableColumn[] = [
  {
    title: 'Name',
    keyPaths: ['name'],
    sortable: true,
  },
  {
    title: 'Thread ID',
    keyPaths: ['threadId'],
    sortable: true,
  },
  {
    title: 'Native ID',
    keyPaths: ['nativeId'],
    sortable: true,
  },
  {
    title: 'Virtual Thread ID',
    keyPaths: ['carryingVirtualThreadId'],
    sortable: true,
  },
  {
    title: 'Priority',
    keyPaths: ['priority'],
    sortable: true,
  },
  {
    title: 'Daemon',
    keyPaths: ['daemon'],
    sortable: true,
  },
  {
    title: 'State',
    keyPaths: ['state'],
    sortable: true,
  },
  {
    title: 'CPU Time',
    keyPaths: ['cpuTimeSec'],
    sortable: true,
  },
  {
    title: 'Elapsed Time',
    keyPaths: ['elapsedTimeSec'],
    sortable: true,
  },
  {
    title: 'Additional Info',
    keyPaths: ['additionalInfo'],
    sortable: true,
  },
];

const stackTraceColumns: TableColumn[] = [
  {
    title: 'File Name',
    keyPaths: ['fileName'],
    sortable: false,
  },
  {
    title: 'Class Name',
    keyPaths: ['className'],
    sortable: false,
  },
  {
    title: 'Method Name',
    keyPaths: ['methodName'],
    sortable: false,
  },
  {
    title: 'Line Number',
    keyPaths: ['lineNumber'],
    sortable: false,
  },
  {
    title: 'Native Method',
    keyPaths: ['nativeMethod'],
    sortable: false,
  },
];

const deadlockColumns: TableColumn[] = [
  {
    title: 'Thread Name',
    keyPaths: ['threadName'],
    sortable: true,
  },
  {
    title: 'Waiting for Monitor',
    keyPaths: ['waitingForMonitor'],
    sortable: true,
  },
  {
    title: 'Waiting for Object',
    keyPaths: ['waitingForObject'],
    sortable: true,
  },
  {
    title: 'Waiting for Type',
    keyPaths: ['waitingForObjectType'],
    sortable: true,
  },
  {
    title: 'Held By',
    keyPaths: ['heldBy'],
    sortable: true,
  },
];

const lockInstancesColumns: TableColumn[] = [
  {
    title: 'Lock ID',
    keyPaths: ['lockId'],
    sortable: true,
  },
  {
    title: 'Class Name',
    keyPaths: ['className'],
    sortable: true,
  },
  {
    title: 'Operation',
    keyPaths: ['operation'],
    sortable: true,
  },
  {
    title: 'Owner Thread Id',
    keyPaths: ['ownerThreadId'],
    sortable: true,
  },
];

export const ThreadDumpAnalysis: React.FC<ThreadDumpAnalysisProps> = ({ ...props }) => {
  const context = React.useContext(ServiceContext);
  const addSubscription = useSubscriptions();
  const location = useLocation();
  const dispatch = useDispatch();
  const modalPrefill = useSelector((state: RootState) => state.modalPrefill);

  const [threadDumps, setThreadDumps] = React.useState<ThreadDump[]>([]);
  const [analysisResult, setAnalysisResult] = React.useState<ThreadDumpAnalysisResult>();
  const [isAnalysisLoading, setIsAnalysisLoading] = React.useState(false);
  const [selectedThreadDump, setSelectedThreadDump] = React.useState('');
  const [target, setTarget] = React.useState(undefined as NullableTarget);
  const [openRows, setOpenRows] = React.useState<number[]>([]);
  const [openDeadlockRows, setOpenDeadlockRows] = React.useState<number[]>([]);
  const [sortBy, getSortParams] = useSort();
  const selectedThreadDumpJvmIdRef = React.useRef<string>();
  const selectedThreadDumpIdRef = React.useRef<string>();
  const appliedPrefillKeyRef = React.useRef<string>();
  const latestPrefillKeyRef = React.useRef<string | undefined>();
  const inFlightPrefillKeyRef = React.useRef<string | undefined>();
  const activeThreadDumpKeyRef = React.useRef<string>();
  const selectedThreadDumpKeyRef = React.useRef<string>();

  const prefill = React.useMemo(
    () => readThreadDumpPrefill({ pathname: location.pathname, state: location.state }, modalPrefill),
    [location.pathname, location.state, modalPrefill],
  );
  const prefillKey = prefill.jvmId && prefill.threadDumpId ? `${prefill.jvmId}/${prefill.threadDumpId}` : undefined;
  const hasPendingPrefill = !!prefillKey && appliedPrefillKeyRef.current !== prefillKey;
  const targetAsObs = React.useMemo(() => of(target), [target]);

  React.useEffect(() => {
    addSubscription(
      context.target.target().subscribe((t) => {
        setTarget((currentTarget) => {
          if (currentTarget && !isSameTarget(currentTarget, t)) {
            const selectedThreadDumpJvmId = selectedThreadDumpJvmIdRef.current;
            if (!selectedThreadDumpJvmId || selectedThreadDumpJvmId !== t?.jvmId) {
              selectedThreadDumpJvmIdRef.current = undefined;
              setAnalysisResult(undefined);
              setSelectedThreadDump('');
            }
          }
          return t;
        });
      }),
    );
  }, [addSubscription, context.target, setTarget]);

  const onToggle = React.useCallback(
    (t: ThreadInfo) => {
      setOpenRows((old) => {
        const typeId = hashCode(t.name ?? '');
        if (old.some((id) => id === typeId)) {
          return old.filter((id) => id !== typeId);
        }
        return [...old, typeId];
      });
    },
    [setOpenRows],
  );

  const onDeadlockRowToggle = React.useCallback(
    (d: DeadlockedThread) => {
      setOpenDeadlockRows((old) => {
        const typeId = hashCode(d.threadName ?? '');
        if (old.some((id) => id === typeId)) {
          return old.filter((id) => id !== typeId);
        }
        return [...old, typeId];
      });
    },
    [setOpenDeadlockRows],
  );

  const emptyTableState = React.useCallback((title: string) => {
    return <EmptyState titleText={title} icon={TopologyIcon} headingLevel="h4" />;
  }, []);

  const stackTraceTable = React.useCallback((trace: StackFrame[]) => {
    return (
      <Card>
        <CardTitle>Stack Trace</CardTitle>
        <Table aria-label="Stack Trace" variant={TableVariant.compact}>
          <Thead>
            <Tr>
              {stackTraceColumns.map(({ title }) => (
                <Th key={`thread-header-${title}`}>{title}</Th>
              ))}
            </Tr>
          </Thead>
          <Tbody>
            {trace.map((s: StackFrame, index: number) => (
              <Tr key={`stack-trace-${index}`}>
                <Td key={`file-name-${index}`} dataLabel={stackTraceColumns[0].title}>
                  {s.fileName ? s.fileName : 'N/A'}
                </Td>
                <Td key={`class-name-${index}`} dataLabel={stackTraceColumns[1].title}>
                  {s.className ? s.className : 'N/A'}
                </Td>
                <Td key={`method-name-${index}`} dataLabel={stackTraceColumns[2].title}>
                  {s.methodName ? s.methodName : 'N/A'}
                </Td>
                <Td key={`line-number-${index}`} dataLabel={stackTraceColumns[3].title}>
                  {s.lineNumber ? s.lineNumber : 'N/A'}
                </Td>
                <Td key={`native-method-${index}`} dataLabel={stackTraceColumns[4].title}>
                  {s.nativeMethod ? `${s.nativeMethod}` : 'false'}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Card>
    );
  }, []);

  const locksTable = React.useCallback((locks: LockInfo[]) => {
    return (
      <Card>
        <CardTitle>Lock Instances</CardTitle>
        <Table aria-label="Lock Instances" variant={TableVariant.compact}>
          <Thead>
            <Tr>
              {lockInstancesColumns.map(({ title }) => (
                <Th key={`thread-header-${title}`}>{title}</Th>
              ))}
            </Tr>
          </Thead>
          <Tbody>
            {locks.map((l: LockInfo, index: number) => (
              <Tr key={`lock-infos-${index}`}>
                <Td key={`lock-id-${index}`} dataLabel={lockInstancesColumns[0].title}>
                  {l.lockId ? l.lockId : 'N/A'}
                </Td>
                <Td key={`lock-class-name-${index}`} dataLabel={lockInstancesColumns[1].title}>
                  {l.className ? l.className : 'N/A'}
                </Td>
                <Td key={`lock-operation-${index}`} dataLabel={lockInstancesColumns[2].title}>
                  {l.operation ? l.operation : 'N/A'}
                </Td>
                <Td key={`lock-owner-id-${index}`} dataLabel={lockInstancesColumns[3].title}>
                  {l.ownerThreadId ? l.ownerThreadId : 'N/A'}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Card>
    );
  }, []);

  const threadSubTable = React.useCallback(
    (t: ThreadInfo | DeadlockedThread) => {
      var stackTraceExists = t.stackTrace && t.stackTrace.length;
      var locksExists = t.locks && t.locks.length;
      return (
        <>
          {stackTraceExists ? stackTraceTable(t.stackTrace!) : emptyTableState('No Stack Trace Available')}
          {locksExists ? locksTable(t.locks!) : emptyTableState('No Lock Instances Available')}
        </>
      );
    },
    [locksTable, stackTraceTable, emptyTableState],
  );

  const displayedDeadlockRowData = React.useMemo(() => {
    const rows: DeadlockRowData[] = [];
    const deadlockedThreads = (analysisResult?.deadlockInfos ?? []).flatMap((d) => d.threads ?? []);
    const sorted = sortResources(
      {
        index: sortBy.index ?? 1,
        direction: sortBy.direction ?? SortByDirection.asc,
      },
      deadlockedThreads,
      threadColumns,
    );
    if (analysisResult) {
      sorted.forEach((d: DeadlockedThread) => {
        rows.push({
          deadlockInfo: d,
          cellContents: [d.threadName, d.waitingForMonitor, d.waitingForObject, d.waitingForObjectType, d.heldBy],
          isExpanded: openDeadlockRows.some((id) => id === hashCode(d.threadName ?? '')),
          children: threadSubTable(d),
        });
      });
    }
    return rows;
  }, [openDeadlockRows, sortBy, threadSubTable, analysisResult]);

  const displayedRowData = React.useMemo(() => {
    const rows: ThreadRowData[] = [];
    const sorted = sortResources(
      {
        index: sortBy.index ?? 1,
        direction: sortBy.direction ?? SortByDirection.asc,
      },
      analysisResult?.threads ? analysisResult.threads : [],
      threadColumns,
    );
    if (analysisResult) {
      sorted.forEach((t: ThreadInfo) => {
        rows.push({
          threadInfo: t,
          cellContents: [
            t.name,
            t.threadId,
            t.nativeId,
            t.carryingVirtualThreadId,
            t.priority,
            t.daemon,
            t.state,
            t.cpuTimeSec,
            t.elapsedTimeSec,
            t.additionalInfo,
          ],
          isExpanded: openRows.some((id) => id === hashCode(t.name ?? '')),
          children: threadSubTable(t),
        });
      });
    }
    return rows;
  }, [openRows, sortBy, threadSubTable, analysisResult]);

  const threadRows = React.useMemo(() => {
    if (displayedRowData) {
      return displayedRowData.map((t: ThreadRowData, index) => (
        <Tbody key={`thread-row-pair-${index}`} isExpanded={t.isExpanded}>
          <Tr key={`thread-row-${index}`}>
            <Td
              key={`thread-row-expandable`}
              expand={{
                rowIndex: index,
                isExpanded: t.isExpanded,
                expandId: `expandable-thread-row-${index}`,
                onToggle: () => onToggle(t.threadInfo),
              }}
            />
            <Td key={`thread-name-${index}`} colSpan={1} dataLabel={threadColumns[0].title}>
              {t.threadInfo.name !== undefined ? t.threadInfo.name : 'N/A'}
            </Td>
            <Td key={`thread-id-${index}`} colSpan={1} dataLabel={threadColumns[1].title}>
              {t.threadInfo.threadId !== undefined ? t.threadInfo.threadId : 'N/A'}
            </Td>
            <Td key={`thread-native-id-${index}`} colSpan={1} dataLabel={threadColumns[2].title}>
              {t.threadInfo.nativeId !== undefined ? t.threadInfo.nativeId : 'N/A'}
            </Td>
            <Td key={`thread-virtual-id-${index}`} colSpan={1} dataLabel={threadColumns[3].title}>
              {t.threadInfo.carryingVirtualThreadId != null ? t.threadInfo.carryingVirtualThreadId : 'N/A'}
            </Td>
            <Td key={`thread-priority-${index}`} colSpan={1} dataLabel={threadColumns[4].title}>
              {t.threadInfo.priority !== undefined ? t.threadInfo.priority : 'N/A'}
            </Td>
            <Td key={`thread-daemon-${index}`} colSpan={1} dataLabel={threadColumns[5].title}>
              {t.threadInfo.daemon !== undefined ? `${t.threadInfo.daemon}` : 'N/A'}
            </Td>
            <Td key={`thread-state-${index}`} colSpan={1} dataLabel={threadColumns[6].title}>
              {t.threadInfo.state !== undefined ? t.threadInfo.state : 'N/A'}
            </Td>
            <Td key={`thread-cpu-time-${index}`} colSpan={1} dataLabel={threadColumns[7].title}>
              {t.threadInfo.cpuTimeSec !== undefined ? t.threadInfo.cpuTimeSec : 'N/A'}
            </Td>
            <Td key={`thread-elapsed-${index}`} colSpan={1} dataLabel={threadColumns[8].title}>
              {t.threadInfo.elapsedTimeSec !== undefined ? t.threadInfo.elapsedTimeSec : 'N/A'}
            </Td>
            <Td key={`thread-additional-info-${index}`} colSpan={1} dataLabel={threadColumns[9].title}>
              {t.threadInfo.additionalInfo !== undefined ? t.threadInfo.additionalInfo : 'N/A'}
            </Td>
          </Tr>
          <Tr key={`thread-row-${index}-expandable-child`} isExpanded={t.isExpanded}>
            <Td dataLabel="thread-details" colSpan={threadColumns.length}>
              <ExpandableRowContent>{t.children}</ExpandableRowContent>
            </Td>
          </Tr>
        </Tbody>
      ));
    } else {
      return emptyTableState('No Threads Available');
    }
  }, [displayedRowData, emptyTableState, onToggle]);

  const findingsRows = React.useMemo(
    () =>
      analysisResult?.specificFindings?.map((f: AnalysisFinding, index: number) => (
        <Tr key={`findings-${index}`}>
          <Td key={`finding-name-${index}`} dataLabel={findingsColumns[0].title}>
            {f.resultName}
          </Td>
          <Td key={`finding-explanation-${index}`} dataLabel={findingsColumns[1].title}>
            {f.explanation}
          </Td>
          <Td key={`finding-score-${index}`} dataLabel={findingsColumns[2].title}>
            {f.score}
          </Td>
        </Tr>
      )),
    [analysisResult],
  );

  const deadlockTable = React.useMemo(() => {
    if (displayedDeadlockRowData.length) {
      return displayedDeadlockRowData.map((d: DeadlockRowData, index) => (
        <Table key={`deadlock-table-${index}`} aria-label="Deadlock Table" variant={TableVariant.compact}>
          <Thead>
            <Tr>
              <Th />
              {deadlockColumns.map(({ title, sortable }, index) => (
                <Th key={`deadlock-header-${title}`} sort={sortable ? getSortParams(index) : undefined}>
                  {title}
                </Th>
              ))}
            </Tr>
          </Thead>
          <Tbody key={`deadlock-row-pair-${index}`} isExpanded={d.isExpanded}>
            <Tr key={`deadlocks`}>
              <Td
                key={`deadlock-row-expandable`}
                expand={{
                  rowIndex: index,
                  isExpanded: d.isExpanded,
                  expandId: `expandable-deadlock-row-${index}`,
                  onToggle: () => onDeadlockRowToggle(d.deadlockInfo),
                }}
              />
              <Td key={`deadlock-thread`} dataLabel={deadlockColumns[0].title}>
                {d.deadlockInfo.threadName ? d.deadlockInfo.threadName : 'N/A'}
              </Td>
              <Td key={`deadlock-monitor`} dataLabel={deadlockColumns[1].title}>
                {d.deadlockInfo.waitingForMonitor ? d.deadlockInfo.waitingForMonitor : 'N/A'}
              </Td>
              <Td key={`deadlock-object`} dataLabel={deadlockColumns[2].title}>
                {d.deadlockInfo.waitingForObject ? d.deadlockInfo.waitingForObject : 'N/A'}
              </Td>
              <Td key={`deadlock-type`} dataLabel={deadlockColumns[3].title}>
                {d.deadlockInfo.waitingForObjectType ? d.deadlockInfo.waitingForObjectType : 'N/A'}
              </Td>
              <Td key={`deadlock-held`} dataLabel={deadlockColumns[4].title}>
                {d.deadlockInfo.heldBy ? d.deadlockInfo.heldBy : 'N/A'}
              </Td>
            </Tr>
            <Tr key={`deadlock-row-${index}-expandable-child`} isExpanded={d.isExpanded}>
              <Td dataLabel="deadlock-details" colSpan={deadlockColumns.length}>
                <ExpandableRowContent>{d.children}</ExpandableRowContent>
              </Td>
            </Tr>
          </Tbody>
        </Table>
      ));
    } else {
      return emptyTableState('No Deadlocks Detected');
    }
  }, [displayedDeadlockRowData, getSortParams, emptyTableState, onDeadlockRowToggle]);

  const queryTargetThreadDumps = React.useCallback(
    (target: Target) => context.api.getTargetThreadDumps(target),
    [context.api],
  );

  const handleThreadDumps = React.useCallback(
    (threadDumps: ThreadDump[]) => {
      setThreadDumps(threadDumps);
    },
    [setThreadDumps],
  );

  const handleThreadDumpAnalysis = React.useCallback((threadDumpKey: string, result: ThreadDumpAnalysisResult) => {
    // Only update state if this response is for the currently active request
    if (activeThreadDumpKeyRef.current === threadDumpKey) {
      setAnalysisResult(result);
    }
  }, []);

  const handleThreadDumpAnalysisError = React.useCallback(() => {
    selectedThreadDumpJvmIdRef.current = undefined;
    appliedPrefillKeyRef.current = undefined;
    setAnalysisResult(undefined);
    setSelectedThreadDump('');
    dispatch(modalPrefillSetIntent(location.pathname, {}));
  }, [dispatch, location.pathname, setAnalysisResult, setSelectedThreadDump]);

  const queryThreadDumpAnalysis = React.useCallback(
    (threadDump: string, jvmId?: string) => {
      const selectedJvmId = jvmId || threadDumps.find((t) => t.threadDumpId === threadDump)?.jvmId;
      selectedThreadDumpJvmIdRef.current = selectedJvmId;
      selectedThreadDumpIdRef.current = threadDump;
      const threadDumpKey = `${selectedJvmId}/${threadDump}`;
      activeThreadDumpKeyRef.current = threadDumpKey;
      setIsAnalysisLoading(true);

      const handleError = () => {
        // Only clear state if this error is for the currently-active request
        if (activeThreadDumpKeyRef.current !== threadDumpKey) {
          return;
        }
        handleThreadDumpAnalysisError();
      };

      const handleFinalize = () => {
        // Only clear loading if this is the active request
        if (activeThreadDumpKeyRef.current !== threadDumpKey) {
          return;
        }
        setIsAnalysisLoading(false);
      };

      if (selectedJvmId) {
        addSubscription(
          context.api
            .analyzeThreadDump(selectedJvmId, threadDump)
            .pipe(finalize(handleFinalize))
            .subscribe({
              next: (result) => handleThreadDumpAnalysis(threadDumpKey, result),
              error: handleError,
            }),
        );
        return;
      }

      addSubscription(
        targetAsObs
          .pipe(
            first(),
            concatMap((target: Target | undefined) => {
              if (target) {
                selectedThreadDumpJvmIdRef.current = target.jvmId;
                return context.api.analyzeThreadDump(target.jvmId ? target.jvmId : '', threadDump);
              }
              return EMPTY;
            }),
            finalize(handleFinalize),
          )
          .subscribe({
            next: (result) => handleThreadDumpAnalysis(threadDumpKey, result),
            error: handleError,
          }),
      );
    },
    [addSubscription, context.api, handleThreadDumpAnalysis, handleThreadDumpAnalysisError, targetAsObs, threadDumps],
  );

  const findTargetByJvmId = React.useCallback(
    (jvmId: string) =>
      context.targets.targets().pipe(
        first(),
        concatMap((targets) => {
          const matchedTarget = targets.find((target) => target.jvmId === jvmId);
          if (matchedTarget) {
            return of(matchedTarget);
          }
          return context.targets.queryForTargets().pipe(
            concatMap(() => context.targets.targets().pipe(first())),
            map((targets) => targets.find((target) => target.jvmId === jvmId)),
          );
        }),
      ),
    [context.targets],
  );

  React.useEffect(() => {
    addSubscription(
      targetAsObs
        .pipe(
          first(),
          concatMap((target: Target | undefined) => {
            if (target) {
              return queryTargetThreadDumps(target);
            } else {
              return of([]);
            }
          }),
        )
        .subscribe({
          next: handleThreadDumps,
        }),
    );
  }, [addSubscription, handleThreadDumps, queryTargetThreadDumps, targetAsObs]);

  React.useEffect(() => {
    addSubscription(
      context.notificationChannel.messages(NotificationCategory.ThreadDumpDeleted).subscribe((msg) => {
        setThreadDumps((old) => old.filter((t) => t.threadDumpId !== msg.message.threadDump.threadDumpId));
      }),
    );
  }, [addSubscription, context.notificationChannel]);

  React.useEffect(() => {
    addSubscription(
      context.notificationChannel.messages(NotificationCategory.ThreadDumpSuccess).subscribe((msg) => {
        setThreadDumps((old) => old.filter((t) => t.threadDumpId !== msg.message.threadDump.threadDumpId));
      }),
    );
  }, [addSubscription, context.notificationChannel]);

  const handleThreadDumpChange = React.useCallback(
    (threadDump?: string) => {
      setSelectedThreadDump(threadDump || '');
      setAnalysisResult(undefined);
      const jvmId = threadDump
        ? threadDumps.find((t) => t.threadDumpId === threadDump)?.jvmId || target?.jvmId
        : undefined;
      selectedThreadDumpJvmIdRef.current = jvmId;
      if (threadDump) {
        const threadDumpKey = `${jvmId}/${threadDump}`;
        selectedThreadDumpKeyRef.current = threadDumpKey;
        appliedPrefillKeyRef.current = threadDumpKey;
        dispatch(modalPrefillSetIntent(location.pathname, { jvmId, threadDumpId: threadDump }));
        queryThreadDumpAnalysis(threadDump, jvmId);
      } else {
        selectedThreadDumpKeyRef.current = undefined;
        activeThreadDumpKeyRef.current = undefined;
        appliedPrefillKeyRef.current = undefined;
        dispatch(modalPrefillSetIntent(location.pathname, {}));
      }
    },
    [
      setSelectedThreadDump,
      setAnalysisResult,
      threadDumps,
      target,
      queryThreadDumpAnalysis,
      dispatch,
      location.pathname,
    ],
  );

  React.useEffect(() => {
    latestPrefillKeyRef.current = prefillKey;
  }, [prefillKey]);

  React.useEffect(() => {
    if (!prefill.jvmId || !prefill.threadDumpId || appliedPrefillKeyRef.current === prefillKey) {
      return;
    }
    // Guard against duplicate requests if effect re-runs before first request completes
    if (inFlightPrefillKeyRef.current === prefillKey) {
      return;
    }
    const { jvmId, threadDumpId } = prefill;
    inFlightPrefillKeyRef.current = prefillKey;

    addSubscription(
      findTargetByJvmId(jvmId).subscribe((target) => {
        if (appliedPrefillKeyRef.current === prefillKey) {
          inFlightPrefillKeyRef.current = undefined;
          return;
        }
        // Discard stale results that have been superseded by a newer prefill
        if (latestPrefillKeyRef.current !== prefillKey) {
          inFlightPrefillKeyRef.current = undefined;
          return;
        }
        inFlightPrefillKeyRef.current = undefined;
        appliedPrefillKeyRef.current = prefillKey;
        setAnalysisResult(undefined);
        selectedThreadDumpJvmIdRef.current = jvmId;
        selectedThreadDumpKeyRef.current = prefillKey;
        setSelectedThreadDump(threadDumpId);
        if (target) {
          context.target.setTarget(target);
        }
        queryThreadDumpAnalysis(threadDumpId, jvmId);
      }),
    );
  }, [
    addSubscription,
    context.target,
    prefill,
    prefillKey,
    findTargetByJvmId,
    queryThreadDumpAnalysis,
    setAnalysisResult,
    setSelectedThreadDump,
  ]);

  const selector = React.useMemo(() => {
    return (
      <ThreadDumpSelector selected={selectedThreadDump} threadDumps={threadDumps} onSelect={handleThreadDumpChange} />
    );
  }, [selectedThreadDump, threadDumps, handleThreadDumpChange]);

  var view;
  if (isAnalysisLoading || (analysisResult == null && hasPendingPrefill)) {
    view = <LoadingView />;
  } else if (analysisResult == null) {
    view = <EmptyState titleText={'Select a Thread Dump to Analyze'} icon={SearchIcon} headingLevel="h4" />;
  } else {
    view = (
      <Grid hasGutter>
        <GridItem span={3}>
          <Card isLarge>
            <CardTitle>JVM Information</CardTitle>
            <CardBody>
              <Content>{analysisResult.jvmInfo}</Content>
              <Content component={ContentVariants.h6}>
                JNI Information
                <Content component={ContentVariants.dl}>
                  {' '}
                  Global References: {analysisResult.jniInfo?.globalRefs ? analysisResult.jniInfo.globalRefs : 'N/A'}
                </Content>
                <Content component={ContentVariants.dl}>
                  {' '}
                  Global References Memory:{' '}
                  {analysisResult.jniInfo?.globalRefsMemory ? analysisResult.jniInfo.globalRefsMemory : 'N/A'}
                </Content>
                <Content component={ContentVariants.dl}>
                  {' '}
                  Weak References: {analysisResult.jniInfo?.weakRefs ? analysisResult.jniInfo.weakRefs : 'N/A'}
                </Content>
                <Content component={ContentVariants.dl}>
                  {' '}
                  Weak References Memory:{' '}
                  {analysisResult.jniInfo?.weakRefsMemory ? analysisResult.jniInfo.weakRefsMemory : 'N/A'}
                </Content>
              </Content>
            </CardBody>
          </Card>
        </GridItem>
        <GridItem span={7}>
          <Card>
            <CardTitle>Lock Instances</CardTitle>
            <CardBody>
              <AggregateDataCard
                data={analysisResult?.aggregateLockInfo}
                title="Lock Instances"
                description="Aggregate Lock Info"
              />
            </CardBody>
          </Card>
        </GridItem>
        <GridItem span={6}>
          <Card>
            <CardTitle>Thread States</CardTitle>
            <CardBody>
              <AggregateDataCard
                data={analysisResult?.aggregateThreadStates}
                title="Thread States"
                description="Aggregate Thread States"
              />
            </CardBody>
          </Card>
        </GridItem>
        <GridItem span={6}>
          <Card>
            <CardTitle>Running Methods</CardTitle>
            <AggregateDataCard
              data={analysisResult?.runningMethods}
              title="Running Methods"
              description="Aggregate Running Methods"
            />
          </Card>
        </GridItem>
        <GridItem>
          <Card>
            <CardTitle>Specific Findings</CardTitle>
            {findingsRows?.length ? (
              <Table aria-label="Specific Findings" variant={TableVariant.compact}>
                <Thead>
                  <Tr>
                    {findingsColumns.map(({ title }) => (
                      <Th key={`findings-${title}`}>{title}</Th>
                    ))}
                  </Tr>
                </Thead>
                <Tbody>{findingsRows}</Tbody>
              </Table>
            ) : (
              emptyTableState('No Specific Findings')
            )}
          </Card>
        </GridItem>
        <GridItem>
          <Card>
            <CardTitle>Deadlock Detection</CardTitle>
            {deadlockTable}
          </Card>
        </GridItem>
        <GridItem>
          <Card>
            <CardTitle>Thread Information</CardTitle>
            <Table aria-label="Threads Table" variant={TableVariant.compact}>
              <Thead>
                <Tr>
                  <Th />
                  {threadColumns.map(({ title, sortable }, index) => (
                    <Th key={`thread-header-${title}`} sort={sortable ? getSortParams(index) : undefined}>
                      {title}
                    </Th>
                  ))}
                </Tr>
              </Thead>
              {threadRows}
            </Table>
          </Card>
        </GridItem>
      </Grid>
    );
  }

  return (
    <TargetView {...props} pageTitle="Visualize Thread Dumps">
      {selector}
      {view}
    </TargetView>
  );
};

export default ThreadDumpAnalysis;
