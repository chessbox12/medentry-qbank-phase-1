import type { ReactNode } from 'react';
export function SessionRoute(): ReactNode;
export function PrivateRow(props: { filter?: string; history?: boolean; empty?: ReactNode }): ReactNode;
export function PrivateLaunch(): ReactNode;
export function usePrivatePoints(enabled: boolean, scope: string): Array<{
  id: string; submitted: number; earned: number; possible: number;
}>;
