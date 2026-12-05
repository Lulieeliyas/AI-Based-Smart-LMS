import React, { useEffect, useState } from 'react';
import { Table, Spinner, Alert, Badge } from 'react-bootstrap';
import apiClient from '../../services/apiClient';

const AuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const response = await apiClient.get('/admin/audit/');
        setLogs(response.data.results || response.data || []);
      } catch (err) {
        setError(err.response?.data?.detail || 'Unable to load audit logs.');
      } finally {
        setLoading(false);
      }
    };
    fetchLogs();
  }, []);

  return (
    <div className="container mt-4">
      <h2><i className="bi bi-clipboard-data me-2"></i>Audit & Activity Logs</h2>
      <p className="text-muted">Monitor all administrative actions, logins, and system changes.</p>

      {error && <Alert variant="danger">{error}</Alert>}

      {loading ? <Spinner animation="border" /> : (
        <Table striped bordered hover responsive className="shadow-sm">
          <thead className="table-dark">
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Action</th>
              <th>IP Address</th>
              <th>Device / Browser</th>
              <th>Status</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr><td colSpan="7" className="text-center">No audit records found.</td></tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td>{new Date(log.timestamp).toLocaleString()}</td>
                  <td><strong>{log.actor || 'System'}</strong></td>
                  <td><Badge bg="info">{log.action}</Badge></td>
                  <td><code>{log.ip_address || 'N/A'}</code></td>
                  <td className="text-truncate" style={{ maxWidth: '200px' }} title={log.user_agent}>
                    {log.user_agent ? log.user_agent.substring(0, 30) + '...' : 'N/A'}
                  </td>
                  <td>
                    <Badge bg={log.success ? 'success' : 'danger'}>
                      {log.success ? 'Success' : 'Failed'}
                    </Badge>
                  </td>
                  <td>
                    <details>
                      <summary>View</summary>
                      <pre className="mt-2 mb-0" style={{ fontSize: '0.8rem' }}>
                        {JSON.stringify(log.details, null, 2)}
                      </pre>
                    </details>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      )}
    </div>
  );
};

export default AuditLogs;