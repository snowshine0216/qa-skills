/**
 * REST client for the objects a case creates, reads and deletes (trimmed: copy and delete only).
 */
export const createOwnedObjectRestClient = ({
    baseUrl,
    credentials,
    projectId: defaultProjectId,
    fetchImpl = globalThis.fetch,
}) => {
    const apiUrl = (path) => new URL(`api/${path}`, baseUrl).toString();

    const copyObject = async ({ id, numericType, projectId, name, folderId }) =>
        expectStatus(
            await request(`objects/${id}/copy?type=${numericType}`, {
                method: 'POST',
                projectId,
                body: { name, folderId },
            }),
            [200, 201],
            `Copy object ${id} as "${name}"`
        );

    const deleteObject = async ({ id, numericType, projectId }) =>
        expectStatus(
            await request(`objects/${id}?type=${numericType}`, { method: 'DELETE', projectId }),
            [204],
            `Delete object ${id}`
        );

    return { projectId: defaultProjectId, copyObject, deleteObject };
};
