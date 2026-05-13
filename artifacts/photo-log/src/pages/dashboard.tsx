import React from "react";
import { Link } from "wouter";
import { useListPhotoLogs, useCreatePhotoLog, getListPhotoLogsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format } from "date-fns";

export default function Dashboard() {
  const { data: logs, isLoading } = useListPhotoLogs();
  const createLog = useCreatePhotoLog();
  const queryClient = useQueryClient();

  const handleCreate = () => {
    createLog.mutate(
      { data: { title: "New Photo Log", date: new Date().toISOString().split("T")[0] } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
        },
      }
    );
  };

  return (
    <div className="container mx-auto max-w-5xl py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Photo Logs</h1>
          <p className="text-muted-foreground mt-1">Field inspection tracking</p>
        </div>
        <Button onClick={handleCreate} disabled={createLog.isPending}>
          {createLog.isPending ? "Creating..." : "Create New Log"}
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Structure ID</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24">Loading logs...</TableCell>
                </TableRow>
              ) : !logs || logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center h-24 text-muted-foreground">
                    No photo logs found. Create one to start.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-medium">{log.title || "Untitled"}</TableCell>
                    <TableCell className="font-mono text-sm">{log.structureId || "-"}</TableCell>
                    <TableCell>{log.date ? format(new Date(log.date), "MMM d, yyyy") : "-"}</TableCell>
                    <TableCell>{log.team || "-"}</TableCell>
                    <TableCell className="text-right">
                      <Link href={`/logs/${log.id}`} className="text-primary hover:underline text-sm font-medium">
                        Open Log
                      </Link>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
