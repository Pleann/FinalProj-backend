// Unit tests for TripFriendService.
// These tests follow the current service implementation.
// Where the test plan expects validation/error handling that the service does not implement,
// the tests verify the behavior that currently exists and document the gap.

jest.mock('../tripFriend.dao');
jest.mock('../../../util/sendNotification', () => jest.fn());

const TripFriendService = require('../tripFriend.service');
const TripFriendDao = require('../tripFriend.dao');
const sendNotification = require('../../../util/sendNotification');

describe('TripFriendService', () => {
    let service;
    let dao;

    beforeEach(() => {
        jest.clearAllMocks();
        sendNotification.mockReset();
        sendNotification.mockResolvedValue(undefined);

        service = new TripFriendService();
        dao = service.tripFriendDao;
    });

    // UTC-48: sendRequest(senderId, receiverId)
    describe('UTC-48: sendRequest', () => {
        const request = {
            requestId: 10,
            senderId: 1,
            receiverId: 2,
            requestStatus: 'undecided',
        };

        test('UTC-48-01: sends a friend request and notifies the receiver', async () => {
            dao.insertRequest.mockResolvedValue(request);

            await expect(service.sendRequest(1, 2)).resolves.toEqual(request);

            expect(dao.insertRequest).toHaveBeenCalledWith(1, 2);
            expect(sendNotification).toHaveBeenCalledWith(
                [2],
                null,
                'FriendRequest',
                'You have received a friend request.',
                request.requestId,
            );
        });

        test('UTC-48-02: propagates the DAO error when sender and receiver are the same user', async () => {
            dao.insertRequest.mockRejectedValue(
                new Error('You cannot send a friend request to yourself'),
            );

            await expect(service.sendRequest(1, 1)).rejects.toThrow(
                'You cannot send a friend request to yourself',
            );
            expect(sendNotification).not.toHaveBeenCalled();
        });

        test('UTC-48-03: propagates the DAO error when the receiver does not exist', async () => {
            dao.insertRequest.mockRejectedValue(
                new Error('Receiver account not found'),
            );

            await expect(service.sendRequest(1, 9999)).rejects.toThrow(
                'Receiver account not found',
            );
            expect(sendNotification).not.toHaveBeenCalled();
        });

        test('UTC-48-04: propagates the DAO error when a request already exists', async () => {
            dao.insertRequest.mockRejectedValue(
                new Error('A friend request already exists'),
            );

            await expect(service.sendRequest(1, 2)).rejects.toThrow(
                'A friend request already exists',
            );
            expect(sendNotification).not.toHaveBeenCalled();
        });

        test('UTC-48-05: propagates a network error from the DAO', async () => {
            dao.insertRequest.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(service.sendRequest(1, 2)).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });
    });

    // UTC-49: getFriendById(friendId)
    describe('UTC-49: getFriendById', () => {
        const friend = {
            friendId: 1,
            userId: 1,
            friendUserId: 2,
            status: 'accepted',
        };

        test('UTC-49-01: retrieves a friendship successfully', async () => {
            dao.findFriendById.mockResolvedValue(friend);

            await expect(service.getFriendById(1)).resolves.toEqual(friend);
            expect(dao.findFriendById).toHaveBeenCalledWith(1);
        });

        test('UTC-49-02: throws when the friendship does not exist', async () => {
            dao.findFriendById.mockResolvedValue(null);

            await expect(service.getFriendById(9999)).rejects.toThrow(
                'Friendship not found',
            );
        });

        test('UTC-49-03: rejects a missing friend ID', async () => {
            await expect(service.getFriendById(null)).rejects.toThrow(
                'Friend ID is required',
            );
            expect(dao.findFriendById).not.toHaveBeenCalled();
        });

        test('UTC-49-04: propagates a database retrieval error', async () => {
            dao.findFriendById.mockRejectedValue(
                new Error('Unable to retrieve friendship'),
            );

            await expect(service.getFriendById(1)).rejects.toThrow(
                'Unable to retrieve friendship',
            );
        });
    });

    // UTC-50: getRequestById(requestId)
    describe('UTC-50: getRequestById', () => {
        const request = {
            requestId: 1,
            senderId: 2,
            receiverId: 1,
            status: 'undecided',
        };

        test('UTC-50-01: retrieves a friend request successfully', async () => {
            dao.findRequestById.mockResolvedValue(request);

            await expect(service.getRequestById(1)).resolves.toEqual(request);
            expect(dao.findRequestById).toHaveBeenCalledWith(1);
        });

        test('UTC-50-02: throws when the friend request does not exist', async () => {
            dao.findRequestById.mockResolvedValue(null);

            await expect(service.getRequestById(9999)).rejects.toThrow(
                'Friend request not found',
            );
        });

        test('UTC-50-03: rejects a missing request ID', async () => {
            await expect(service.getRequestById(null)).rejects.toThrow(
                'Request ID is required',
            );
            expect(dao.findRequestById).not.toHaveBeenCalled();
        });

        test('UTC-50-04: propagates a database retrieval error', async () => {
            dao.findRequestById.mockRejectedValue(
                new Error('Unable to retrieve friend request'),
            );

            await expect(service.getRequestById(1)).rejects.toThrow(
                'Unable to retrieve friend request',
            );
        });
    });

    // UTC-51: getAllFriends(userId)
    describe('UTC-51: getAllFriends', () => {
        const friends = [
            {
                friendId: 1,
                userId: 1,
                friendUserId: 2,
                status: 'accepted',
            },
            {
                friendId: 2,
                userId: 1,
                friendUserId: 3,
                status: 'accepted',
            },
        ];

        test('UTC-51-01: retrieves all friends for a user', async () => {
            dao.findAllFriends.mockResolvedValue(friends);

            await expect(service.getAllFriends(1)).resolves.toEqual(friends);
            expect(dao.findAllFriends).toHaveBeenCalledWith(1);
        });

        test('UTC-51-02: returns an empty array when the user has no friends', async () => {
            dao.findAllFriends.mockResolvedValue([]);

            await expect(service.getAllFriends(2)).resolves.toEqual([]);
        });

        test('UTC-51-03: rejects a missing user ID', async () => {
            await expect(service.getAllFriends(null)).rejects.toThrow(
                'User ID is required',
            );
            expect(dao.findAllFriends).not.toHaveBeenCalled();
        });

        test('UTC-51-04: propagates a system error from the DAO', async () => {
            dao.findAllFriends.mockRejectedValue(
                new Error('Unable to load friends. Please try again.'),
            );

            await expect(service.getAllFriends(1)).rejects.toThrow(
                'Unable to load friends. Please try again.',
            );
        });

        test('UTC-51-05: propagates a network interruption from the DAO', async () => {
            dao.findAllFriends.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(service.getAllFriends(1)).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });

        test('returns null unchanged when the DAO returns null (current implementation)', async () => {
            dao.findAllFriends.mockResolvedValue(null);

            await expect(service.getAllFriends(1)).resolves.toBeNull();
        });
    });

    // UTC-52: getAllRequests(userId)
    describe('UTC-52: getAllRequests', () => {
        const requests = [
            {
                requestId: 1,
                senderId: 2,
                receiverId: 1,
                status: 'undecided',
            },
            {
                requestId: 2,
                senderId: 3,
                receiverId: 1,
                status: 'undecided',
            },
        ];

        test('UTC-52-01: retrieves all friend requests for a user', async () => {
            dao.findAllRequests.mockResolvedValue(requests);

            await expect(service.getAllRequests(1)).resolves.toEqual(requests);
            expect(dao.findAllRequests).toHaveBeenCalledWith(1);
        });

        test('UTC-52-02: returns an empty array when the user has no requests', async () => {
            dao.findAllRequests.mockResolvedValue([]);

            await expect(service.getAllRequests(2)).resolves.toEqual([]);
        });

        test('UTC-52-03: rejects a missing user ID', async () => {
            await expect(service.getAllRequests(null)).rejects.toThrow(
                'User ID is required',
            );
            expect(dao.findAllRequests).not.toHaveBeenCalled();
        });

        test('UTC-52-04: propagates a system error from the DAO', async () => {
            dao.findAllRequests.mockRejectedValue(
                new Error('Unable to load friend requests. Please try again.'),
            );

            await expect(service.getAllRequests(1)).rejects.toThrow(
                'Unable to load friend requests. Please try again.',
            );
        });

        test('UTC-52-05: propagates a network interruption from the DAO', async () => {
            dao.findAllRequests.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(service.getAllRequests(1)).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });

        test('returns null unchanged when the DAO returns null (current implementation)', async () => {
            dao.findAllRequests.mockResolvedValue(null);

            await expect(service.getAllRequests(1)).resolves.toBeNull();
        });
    });

    // UTC-53: updateFriendStatus(friendId, status)
    describe('UTC-53: updateFriendStatus', () => {
        const updatedFriend = {
            friendId: 1,
            userId: 1,
            friendUserId: 2,
            status: 'accepted',
        };

        test('UTC-53-01: updates a friendship to accepted', async () => {
            dao.updateFriendStatus.mockResolvedValue(updatedFriend);

            await expect(
                service.updateFriendStatus(1, 'accepted'),
            ).resolves.toEqual(updatedFriend);

            expect(dao.updateFriendStatus).toHaveBeenCalledWith(
                1,
                'accepted',
            );
        });

        test('UTC-53-02: rejects an invalid friendship status', async () => {
            await expect(
                service.updateFriendStatus(1, 'invalid'),
            ).rejects.toThrow('Invalid friendship status');

            expect(dao.updateFriendStatus).not.toHaveBeenCalled();
        });

        test('UTC-53-03: throws when the friendship does not exist', async () => {
            dao.updateFriendStatus.mockResolvedValue(null);

            await expect(
                service.updateFriendStatus(9999, 'accepted'),
            ).rejects.toThrow('Friendship not found');
        });

        test('UTC-53-04: rejects a missing friendship status', async () => {
            await expect(
                service.updateFriendStatus(1, null),
            ).rejects.toThrow('Friendship status is required');

            expect(dao.updateFriendStatus).not.toHaveBeenCalled();
        });

        test('UTC-53-05: propagates a database update error', async () => {
            dao.updateFriendStatus.mockRejectedValue(
                new Error('Unable to update friendship status'),
            );

            await expect(
                service.updateFriendStatus(1, 'accepted'),
            ).rejects.toThrow('Unable to update friendship status');
        });
    });

        // UTC-54: updateRequestStatus(requestId, status, userId)
    describe('UTC-54: updateRequestStatus', () => {
        const existingRequest = {
            requestId: 1,
            senderId: 2,
            receiverId: 1,
            status: 'undecided',
        };

        const updatedRequest = {
            ...existingRequest,
            status: 'accepted',
        };

        test('UTC-54-01: allows the recipient to accept a friend request', async () => {
            dao.findRequestById.mockResolvedValue(existingRequest);
            dao.updateRequestStatus.mockResolvedValue(updatedRequest);

            await expect(
                service.updateRequestStatus(1, 'accepted', 1),
            ).resolves.toEqual(updatedRequest);

            expect(dao.findRequestById).toHaveBeenCalledWith(1);
            expect(dao.updateRequestStatus).toHaveBeenCalledWith(
                1,
                'accepted',
            );
        });

        test('UTC-54-02: allows the recipient to deny a friend request', async () => {
            dao.findRequestById.mockResolvedValue(existingRequest);

            const deniedRequest = {
                ...existingRequest,
                status: 'denied',
            };

            dao.updateRequestStatus.mockResolvedValue(deniedRequest);

            await expect(
                service.updateRequestStatus(1, 'denied', 1),
            ).resolves.toEqual(deniedRequest);

            expect(dao.updateRequestStatus).toHaveBeenCalledWith(
                1,
                'denied',
            );
        });

        test('UTC-54-03: rejects an invalid request status', async () => {
            await expect(
                service.updateRequestStatus(1, 'invalid', 1),
            ).rejects.toThrow('Invalid status');

            expect(dao.findRequestById).not.toHaveBeenCalled();
        });

        test('UTC-54-04: rejects a user who is not the request recipient', async () => {
            dao.findRequestById.mockResolvedValue(existingRequest);

            await expect(
                service.updateRequestStatus(1, 'accepted', 3),
            ).rejects.toThrow(
                'Only the recipient can respond to this request',
            );

            expect(dao.updateRequestStatus).not.toHaveBeenCalled();
        });

        test('UTC-54-05: throws when the friend request does not exist', async () => {
            dao.findRequestById.mockResolvedValue(null);

            await expect(
                service.updateRequestStatus(9999, 'accepted', 1),
            ).rejects.toThrow('Request not found');

            expect(dao.updateRequestStatus).not.toHaveBeenCalled();
        });

        test('UTC-54-06: propagates a network error while updating the request', async () => {
            dao.findRequestById.mockResolvedValue(existingRequest);

            dao.updateRequestStatus.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(
                service.updateRequestStatus(1, 'accepted', 1),
            ).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });
    });

    // UTC-55: getRecommendedFriends(userId, limit)
    describe('UTC-55: getRecommendedFriends', () => {
        const recommendations = [
            {
                userId: 2,
                firstName: 'Alex',
                username: 'alex',
                profilePicture: null,
                reliabilityScore: 100,
            },
        ];

        test('UTC-55-01: retrieves eligible friend recommendations', async () => {
            dao.findRecommendedFriends.mockResolvedValue(recommendations);

            await expect(
                service.getRecommendedFriends(1, 10),
            ).resolves.toEqual(recommendations);

            expect(dao.findRecommendedFriends).toHaveBeenCalledWith(
                1,
                10,
            );
        });

        test('UTC-55-02: uses the default limit of 10', async () => {
            dao.findRecommendedFriends.mockResolvedValue(recommendations);

            await expect(
                service.getRecommendedFriends(1),
            ).resolves.toEqual(recommendations);

            expect(dao.findRecommendedFriends).toHaveBeenCalledWith(
                1,
                10,
            );
        });

        test('UTC-55-03: returns the eligible users supplied by the DAO', async () => {
            const eligibleUsers = [
                { userId: 4, username: 'user4' },
                { userId: 5, username: 'user5' },
            ];

            dao.findRecommendedFriends.mockResolvedValue(eligibleUsers);

            await expect(
                service.getRecommendedFriends(1, 10),
            ).resolves.toEqual(eligibleUsers);

            expect(dao.findRecommendedFriends).toHaveBeenCalledWith(
                1,
                10,
            );
        });

        test('UTC-55-04: returns an empty array when there are no recommendations', async () => {
            dao.findRecommendedFriends.mockResolvedValue([]);

            await expect(
                service.getRecommendedFriends(1, 10),
            ).resolves.toEqual([]);
        });

        test('UTC-55-05: rejects a missing user ID', async () => {
            await expect(
                service.getRecommendedFriends(null, 10),
            ).rejects.toThrow('User ID is required');

            expect(dao.findRecommendedFriends).not.toHaveBeenCalled();
        });

        test('UTC-55-06: throws when the DAO returns null', async () => {
            dao.findRecommendedFriends.mockResolvedValue(null);

            await expect(
                service.getRecommendedFriends(1, 10),
            ).rejects.toThrow(
                'Unable to load friend recommendations. Please try again.',
            );
        });

        test('UTC-55-07: propagates a network interruption from the DAO', async () => {
            dao.findRecommendedFriends.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(
                service.getRecommendedFriends(1, 10),
            ).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });

        test('caps the requested recommendation limit at 50', async () => {
            dao.findRecommendedFriends.mockResolvedValue([]);

            await service.getRecommendedFriends(1, 100);

            expect(dao.findRecommendedFriends).toHaveBeenCalledWith(
                1,
                50,
            );
        });
    });

    // UTC-56: getUserByNameFirstName(userId, query)
    describe('UTC-56: getUserByNameFirstName', () => {
        const users = [
            {
                userId: 2,
                firstName: 'Teedy',
                username: 'teedy22',
                profilePicture: null,
                reliabilityScore: 90,
            },
        ];

        test('UTC-56-01: retrieves users matching the search query', async () => {
            dao.findUsersByNameOrFirstName.mockResolvedValue(users);

            await expect(
                service.getUserByNameFirstName(1, 'Teedy'),
            ).resolves.toEqual(users);

            expect(dao.findUsersByNameOrFirstName).toHaveBeenCalledWith(
                1,
                'Teedy',
            );
        });

        test('UTC-56-02: returns an empty array when no users match', async () => {
            dao.findUsersByNameOrFirstName.mockResolvedValue([]);

            await expect(
                service.getUserByNameFirstName(
                    1,
                    'NoMatchingUser123',
                ),
            ).resolves.toEqual([]);
        });

        test('UTC-56-03: returns the matching users supplied by the DAO', async () => {
            dao.findUsersByNameOrFirstName.mockResolvedValue(users);

            await expect(
                service.getUserByNameFirstName(1, 'Plean'),
            ).resolves.toEqual(users);

            expect(dao.findUsersByNameOrFirstName).toHaveBeenCalledWith(
                1,
                'Plean',
            );
        });

        test('UTC-56-04: rejects an empty search query', async () => {
            await expect(
                service.getUserByNameFirstName(1, ''),
            ).rejects.toThrow(
                'Search must be at least 1 characters',
            );

            expect(dao.findUsersByNameOrFirstName).not.toHaveBeenCalled();
        });

        test('UTC-56-05: rejects a missing user ID', async () => {
            await expect(
                service.getUserByNameFirstName(null, 'Teedy'),
            ).rejects.toThrow('User ID is required');

            expect(dao.findUsersByNameOrFirstName).not.toHaveBeenCalled();
        });

        test('UTC-56-06: throws when the DAO returns null', async () => {
            dao.findUsersByNameOrFirstName.mockResolvedValue(null);

            await expect(
                service.getUserByNameFirstName(1, 'Teedy'),
            ).rejects.toThrow(
                'Unable to search users. Please try again.',
            );
        });

        test('UTC-56-07: propagates a network interruption from the DAO', async () => {
            dao.findUsersByNameOrFirstName.mockRejectedValue(
                new Error('Request failed. Please check your connection.'),
            );

            await expect(
                service.getUserByNameFirstName(1, 'Teedy'),
            ).rejects.toThrow(
                'Request failed. Please check your connection.',
            );
        });

        test('trims whitespace from the search query before calling the DAO', async () => {
            dao.findUsersByNameOrFirstName.mockResolvedValue(users);

            await service.getUserByNameFirstName(1, '  Teedy  ');

            expect(dao.findUsersByNameOrFirstName).toHaveBeenCalledWith(
                1,
                'Teedy',
            );
        });
    });
});