import { NotificationService } from './notification-service';
import { supabase } from '../supabase/supabase';

/**
 * Notification Triggers - Automatically create notifications for app events
 * This ensures all user actions generate appropriate notifications
 */

export class NotificationTriggers {
  /**
   * Trigger notification when a friend request is sent
   */
  static async onFriendRequestSent(fromUserId: string, toUserId: string) {
    try {
      // Get sender's name
      const { data: senderData } = await supabase
        .from('public_profiles')
        .select('name')
        .eq('id', fromUserId)
        .single();

      if (senderData) {
        await NotificationService.createNotification({
          userId: toUserId,
          type: 'friend_request',
          senderId: fromUserId,
          relatedId: fromUserId,
          relatedType: 'user',
          title: 'New Friend Request',
          message: `New friend request from ${senderData.name}`,
          data: { fromUserName: senderData.name },
        });
      }
    } catch (error) {
      console.error('Error creating friend request notification:', error);
    }
  }

  /**
   * Trigger notification when a friend request is accepted
   */
  static async onFriendRequestAccepted(fromUserId: string, toUserId: string) {
    try {
      // Get acceptor's name
      const { data: acceptorData } = await supabase
        .from('public_profiles')
        .select('name')
        .eq('id', toUserId)
        .single();

      if (acceptorData) {
        await NotificationService.createNotification({
          userId: fromUserId,
          type: 'friend_request_accepted',
          senderId: toUserId,
          relatedId: toUserId,
          relatedType: 'user',
          title: 'Friend Request Accepted',
          message: `${acceptorData.name} accepted your friend request`,
          data: { acceptorName: acceptorData.name },
        });
      }
    } catch (error) {
      console.error('Error creating friend request accepted notification:', error);
    }
  }

  /**
   * Trigger notification when a user gets a new follower
   */
  static async onNewFollower(followerId: string, followedId: string) {
    try {
      await NotificationService.createNotification({
        userId: followedId,
        type: 'new_follower',
        relatedId: followerId,
        relatedType: 'user',
        title: 'New Follower',
        message: 'You have a new follower.',
      });
    } catch (error) {
      console.error('Error creating new follower notification:', error);
    }
  }

  static async onMessageSent(
    toUserId: string,
    conversationId: string,
    notificationType: 'message' | 'marketplace_message' = 'message'
  ) {
    try {
      await NotificationService.createNotification({
        userId: toUserId,
        type: notificationType,
        relatedId: conversationId,
        relatedType: 'conversation',
        title: 'New Message',
        message: 'You have a new message.',
      });
    } catch (error) {
      console.error('Error creating message notification:', error);
    }
  }

  static async onGroupMessageSent(conversationId: string, senderId: string) {
    try {
      const [{ data: conversation }, { data: members }] = await Promise.all([
        supabase.from('conversations').select('title').eq('id', conversationId).single(),
        supabase.from('conversation_members').select('user_id, muted_until').eq('conversation_id', conversationId).eq('status', 'active'),
      ]);
      const title = conversation?.title || 'Group chat';
      const now = Date.now();
      await Promise.all(
        (members || [])
          .filter((member) => member.user_id !== senderId)
          .filter((member) => !member.muted_until || new Date(member.muted_until).getTime() <= now)
          .map((member) => NotificationService.createNotification({
            userId: member.user_id, senderId, type: 'message', relatedId: conversationId,
            relatedType: 'conversation', title, message: `New message in ${title}.`,
          }))
      );
    } catch (error) {
      console.error('Error creating group message notifications:', error);
    }
  }

  static async onGroupMembersAdded(conversationId: string, memberIds: string[], senderId: string) {
    try {
      const { data: conversation } = await supabase.from('conversations').select('title').eq('id', conversationId).single();
      const title = conversation?.title || 'a group chat';
      await Promise.all(memberIds.map((userId) => NotificationService.createNotification({
        userId, senderId, type: 'group_invite', relatedId: conversationId, relatedType: 'conversation',
        title: `Added to ${title}`, message: `You were added to ${title}.`,
      })));
    } catch (error) {
      console.error('Error creating group invitation notifications:', error);
    }
  }

  /**
   * Trigger notification when a post is liked
   */
  static async onPostLiked(postId: string, likerId: string) {
    try {
      // Get post details and owner
      const { data: postData } = await supabase
        .from('posts')
        .select('user_id')
        .eq('id', postId)
        .single();

      if (postData && postData.user_id !== likerId) {
        await NotificationService.createNotification({
          userId: postData.user_id,
          type: 'post_like',
          senderId: likerId,
          relatedId: postId,
          relatedType: 'post',
          title: 'Post activity',
          message: 'Someone liked your post.',
        });
      }
    } catch (error) {
      console.error('Error creating post like notification:', error);
    }
  }

  /**
   * Trigger removal of like actor when a post is unliked
   */
  static async onPostUnliked(postId: string, userId: string) {
    try {
      const { data: post } = await supabase
        .from('posts')
        .select('user_id')
        .eq('id', postId)
        .single();
      if (!post || post.user_id === userId) return;
      await NotificationService.removeNotificationActor({
        userId: post.user_id,
        type: 'post_like',
        senderId: userId,
        relatedId: postId,
      });
    } catch (e) {
      console.error('Error removing like notification actor:', e);
    }
  }

  /**
   * Trigger notification when a post is commented on
   */
  static async onPostCommented(postId: string, commenterId: string) {
    try {
      // Get post details and owner
      const { data: postData } = await supabase
        .from('posts')
        .select('user_id')
        .eq('id', postId)
        .single();

      if (postData && postData.user_id !== commenterId) {
        await NotificationService.createNotification({
          userId: postData.user_id,
          type: 'post_comment',
          senderId: commenterId,
          relatedId: postId,
          relatedType: 'post',
          title: 'Post activity',
          message: 'Someone commented on your post.',
        });
      }
    } catch (error) {
      console.error('Error creating post comment notification:', error);
    }
  }

  /**
   * Trigger notification when someone is interested in a marketplace item
   */
  static async onMarketplaceItemInterest(itemId: string, buyerId: string) {
    try {
      // Get item details and seller
      const { data: itemData } = await supabase
        .from('posts')
        .select('user_id, text, title')
        .eq('id', itemId)
        .eq('category', 'For Sale')
        .single();

      if (itemData && itemData.user_id !== buyerId) {
        // Get buyer's name
        const { data: buyerData } = await supabase
          .from('public_profiles')
          .select('name')
          .eq('id', buyerId)
          .single();

        if (buyerData) {
          await NotificationService.createMarketplaceInterestNotification(
            itemData.user_id,
            buyerId,
            buyerData.name,
            itemId,
            itemData.title || itemData.text
          );
        }
      }
    } catch (error) {
      console.error('Error creating marketplace interest notification:', error);
    }
  }

  /**
   * Trigger notification when a user is mentioned in a post or comment
   */
  static async onUserMentioned(
    mentionedUserId: string,
    mentionerId: string,
    postId: string,
    content: string
  ) {
    try {
      // Get mentioner's name
      const { data: mentionerData } = await supabase
        .from('public_profiles')
        .select('name')
        .eq('id', mentionerId)
        .single();

      if (mentionerData) {
        await NotificationService.createNotification({
          userId: mentionedUserId,
          type: 'mention',
          senderId: mentionerId,
          relatedId: postId,
          relatedType: 'post',
          title: 'You were mentioned',
          message: `${mentionerData.name} mentioned you in a post`,
          data: { mentionerName: mentionerData.name, postId, content },
        });
      }
    } catch (error) {
      console.error('Error creating mention notification:', error);
    }
  }

  /**
   * Trigger notification when an event is created and users are invited
   */
  static async onEventInvite(
    eventId: string,
    inviterId: string,
    inviteeIds: string[],
    eventTitle: string
  ) {
    try {
      // Get inviter's name
      const { data: inviterData } = await supabase
        .from('public_profiles')
        .select('name')
        .eq('id', inviterId)
        .single();

      if (inviterData) {
        // Create notifications for all invitees
        const notificationPromises = inviteeIds.map((inviteeId) =>
          NotificationService.createEventInviteNotification(
            inviteeId,
            inviterId,
            inviterData.name,
            eventId,
            eventTitle
          )
        );

        await Promise.all(notificationPromises);
      }
    } catch (error) {
      console.error('Error creating event invite notifications:', error);
    }
  }

  /**
   * Trigger welcome notification for new users
   */
  static async onUserSignup(userId: string, userName: string) {
    try {
      await NotificationService.createWelcomeNotification(userId, userName);
    } catch (error) {
      console.error('Error creating welcome notification:', error);
    }
  }

  /**
   * Trigger notification when a marketplace item is sold
   */
  static async onMarketplaceItemSold(
    itemId: string,
    sellerId: string,
    buyerId: string,
    itemTitle: string
  ) {
    try {
      // Get buyer's name
      const { data: buyerData } = await supabase
        .from('public_profiles')
        .select('name')
        .eq('id', buyerId)
        .single();

      if (buyerData) {
        await NotificationService.createNotification({
          userId: sellerId,
          type: 'marketplace_item_sold',
          senderId: buyerId,
          relatedId: itemId,
          relatedType: 'marketplace_item',
          title: 'Item Sold!',
          message: `${buyerData.name} purchased "${itemTitle}"`,
          data: { buyerName: buyerData.name, itemId, itemTitle },
        });
      }
    } catch (error) {
      console.error('Error creating marketplace sold notification:', error);
    }
  }

  /**
   * Trigger notification for community updates
   */
  static async onCommunityUpdate(
    userIds: string[],
    title: string,
    message: string,
    data?: Record<string, any>
  ) {
    try {
      const notificationPromises = userIds.map((userId) =>
        NotificationService.createNotification({
          userId,
          type: 'community_update',
          title,
          message,
          data,
        })
      );

      await Promise.all(notificationPromises);
    } catch (error) {
      console.error('Error creating community update notifications:', error);
    }
  }

  /**
   * Trigger notification for system announcements
   */
  static async onSystemAnnouncement(
    userIds: string[],
    title: string,
    message: string,
    data?: Record<string, any>
  ) {
    try {
      const notificationPromises = userIds.map((userId) =>
        NotificationService.createNotification({
          userId,
          type: 'system_announcement',
          title,
          message,
          data,
        })
      );

      await Promise.all(notificationPromises);
    } catch (error) {
      console.error('Error creating system announcement notifications:', error);
    }
  }

  /**
   * Trigger notification when someone views a user's profile
   * Profile view notifications are disabled.
   */
  /**
   * Trigger notification when someone views a user's profile
   * Profile view notifications are disabled.
   */
  static async onProfileView(_viewedUserId: string, _viewerId: string) {
    // Profile view notifications intentionally disabled
  }

  /**
   * Booking Triggers
   */
  static async onBookingRequested(params: {
    providerOwnerId: string;
    customerName: string;
    serviceName: string;
    appointmentTime: string;
    bookingId: string;
  }) {
    try {
      const formattedDate = new Date(params.appointmentTime).toLocaleString();
      await NotificationService.createNotification({
        userId: params.providerOwnerId,
        type: 'booking_requested',
        title: 'New Booking Request',
        message: `${params.customerName} requested a booking for "${params.serviceName}" on ${formattedDate}`,
        relatedId: params.bookingId,
        relatedType: 'booking',
        data: { bookingId: params.bookingId },
      });
    } catch (error) {
      console.error('Error creating booking requested notification:', error);
    }
  }

  static async onBookingConfirmed(params: {
    customerId: string;
    businessName: string;
    serviceName: string;
    appointmentTime: string;
    bookingId: string;
  }) {
    try {
      const formattedDate = new Date(params.appointmentTime).toLocaleString();
      await NotificationService.createNotification({
        userId: params.customerId,
        type: 'booking_confirmed',
        title: 'Booking Confirmed!',
        message: `Your booking for "${params.serviceName}" with ${params.businessName} on ${formattedDate} is confirmed`,
        relatedId: params.bookingId,
        relatedType: 'booking',
        data: { bookingId: params.bookingId },
      });
    } catch (error) {
      console.error('Error creating booking confirmed notification:', error);
    }
  }

  static async onBookingCancelled(params: {
    targetUserId: string;
    cancellerName: string;
    serviceName: string;
    isLate: boolean;
    bookingId: string;
  }) {
    try {
      const type = 'booking_cancelled';
      const title = params.isLate ? 'Late Booking Cancellation' : 'Booking Cancelled';
      const message = params.isLate
        ? `${params.cancellerName} cancelled the booking for "${params.serviceName}" (< 5h notice). A strike has been recorded.`
        : `${params.cancellerName} cancelled the booking for "${params.serviceName}".`;

      await NotificationService.createNotification({
        userId: params.targetUserId,
        type,
        title,
        message,
        relatedId: params.bookingId,
        relatedType: 'booking',
        data: { bookingId: params.bookingId },
      });
    } catch (error) {
      console.error('Error creating booking cancelled notification:', error);
    }
  }

  static async onBookingNoShow(params: {
    targetUserId: string;
    serviceName: string;
    party: 'customer' | 'provider';
    bookingId: string;
  }) {
    try {
      await NotificationService.createNotification({
        userId: params.targetUserId,
        type: 'booking_no_show',
        title: 'Booking No-Show Recorded',
        message: `A no-show was recorded for "${params.serviceName}". A strike has been added to your account.`,
        relatedId: params.bookingId,
        relatedType: 'booking',
        data: { bookingId: params.bookingId },
      });
    } catch (error) {
      console.error('Error creating booking no-show notification:', error);
    }
  }
}
