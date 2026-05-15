export class ConnectorError extends Error {
  constructor(
    public readonly connectorId: string,
    message: string
  ) {
    super(`[Connector:${connectorId}] ${message}`);
    this.name = 'ConnectorError';
  }
}
