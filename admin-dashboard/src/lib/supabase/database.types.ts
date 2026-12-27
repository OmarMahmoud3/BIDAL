export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      admin_audit_logs: {
        Row: {
          action: string;
          actor_id: string;
          actor_role: string;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: string;
          metadata: NonNullable<Json>;
          outcome: string;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id: string;
          actor_role: string;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: string;
          metadata?: NonNullable<Json>;
          outcome?: string;
          reason?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string;
          actor_role?: string;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          outcome?: string;
          reason?: string | null;
        };
        Relationships: [];
      };
      admin_notification_campaigns: {
        Row: {
          audience_type: string;
          body: string;
          created_at: string;
          eligible_recipients_count: number;
          id: string;
          idempotency_key: string;
          sender_id: string;
          sender_role: string;
          target_governorate: string | null;
          target_user_id: string | null;
          template_key: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          audience_type: string;
          body: string;
          created_at?: string;
          eligible_recipients_count?: number;
          id?: string;
          idempotency_key: string;
          sender_id: string;
          sender_role: string;
          target_governorate?: string | null;
          target_user_id?: string | null;
          template_key?: string | null;
          title: string;
        };
        Update: {
          audience_type?: string;
          body?: string;
          created_at?: string;
          eligible_recipients_count?: number;
          id?: string;
          idempotency_key?: string;
          sender_id?: string;
          sender_role?: string;
          target_governorate?: string | null;
          target_user_id?: string | null;
          template_key?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_admin_notification_campaigns_target_user";
            columns: ["target_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_role_permissions: {
        Row: {
          permission: string;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          permission: string;
          role: string;
        };
        Update: {
          permission?: string;
          role?: string;
        };
        Relationships: [];
      };
      admin_settings: {
        Row: {
          category: string;
          description_ar: string;
          key: string;
          label_ar: string;
          updated_at: string;
          updated_by: string | null;
          value_json: NonNullable<Json>;
          value_type: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          description_ar: string;
          key: string;
          label_ar: string;
          updated_at?: string;
          updated_by?: string | null;
          value_json: NonNullable<Json>;
          value_type: string;
        };
        Update: {
          category?: string;
          description_ar?: string;
          key?: string;
          label_ar?: string;
          updated_at?: string;
          updated_by?: string | null;
          value_json?: NonNullable<Json>;
          value_type?: string;
        };
        Relationships: [];
      };
      admin_users: {
        Row: {
          created_at: string;
          created_by: string | null;
          deactivated_at: string | null;
          is_active: boolean;
          role: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          deactivated_at?: string | null;
          is_active?: boolean;
          role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          deactivated_at?: string | null;
          is_active?: boolean;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          created_at: string;
          description_ar: string | null;
          icon_name: string | null;
          id: string;
          image_url: string | null;
          is_active: boolean;
          name_ar: string;
          name_en: string;
          parent_id: string | null;
          slug: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description_ar?: string | null;
          icon_name?: string | null;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          name_ar: string;
          name_en: string;
          parent_id?: string | null;
          slug: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          description_ar?: string | null;
          icon_name?: string | null;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          name_ar?: string;
          name_en?: string;
          parent_id?: string | null;
          slug?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          buyer_id: string;
          created_at: string;
          id: string;
          last_message_at: string;
          listing_id: string;
          seller_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          buyer_id?: string;
          created_at?: string;
          id?: string;
          last_message_at?: string;
          listing_id: string;
          seller_id: string;
          updated_at?: string;
        };
        Update: {
          buyer_id?: string;
          created_at?: string;
          id?: string;
          last_message_at?: string;
          listing_id?: string;
          seller_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      favorites: {
        Row: {
          created_at: string;
          listing_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          listing_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          listing_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      listing_images: {
        Row: {
          created_at: string;
          id: string;
          listing_id: string;
          owner_id: string;
          position: number;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          listing_id: string;
          owner_id?: string;
          position?: number;
          storage_path: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          listing_id?: string;
          owner_id?: string;
          position?: number;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "listing_images_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listing_images_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      listings: {
        Row: {
          category_id: string;
          city: string | null;
          course_name: string | null;
          created_at: string;
          currency: string;
          description: string;
          exchange_preferences: string | null;
          faculty: string | null;
          governorate: string;
          grade_level: string | null;
          id: string;
          item_condition: string;
          listing_mode: string;
          owner_id: string;
          price_egp: number | null;
          status: string;
          subject: string | null;
          title: string;
          university: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          city?: string | null;
          course_name?: string | null;
          created_at?: string;
          currency?: string;
          description: string;
          exchange_preferences?: string | null;
          faculty?: string | null;
          governorate: string;
          grade_level?: string | null;
          id?: string;
          item_condition: string;
          listing_mode: string;
          owner_id?: string;
          price_egp?: number | null;
          status?: string;
          subject?: string | null;
          title: string;
          university?: string | null;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          city?: string | null;
          course_name?: string | null;
          created_at?: string;
          currency?: string;
          description?: string;
          exchange_preferences?: string | null;
          faculty?: string | null;
          governorate?: string;
          grade_level?: string | null;
          id?: string;
          item_condition?: string;
          listing_mode?: string;
          owner_id?: string;
          price_egp?: number | null;
          status?: string;
          subject?: string | null;
          title?: string;
          university?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "listings_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          body: string;
          conversation_id: string;
          created_at: string;
          id: string;
          read_at: string | null;
          sender_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          sender_id?: string;
        };
        Update: {
          body?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          read_at?: string | null;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          admin_notices_enabled: boolean;
          listing_status_enabled: boolean;
          listing_updates_enabled: boolean;
          new_message_enabled: boolean;
          push_enabled: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_notices_enabled?: boolean;
          listing_status_enabled?: boolean;
          listing_updates_enabled?: boolean;
          new_message_enabled?: boolean;
          push_enabled?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          admin_notices_enabled?: boolean;
          listing_status_enabled?: boolean;
          listing_updates_enabled?: boolean;
          new_message_enabled?: boolean;
          push_enabled?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          is_read: boolean;
          push_error: string | null;
          push_status: string;
          read_at: string | null;
          recipient_id: string;
          source_entity_id: string | null;
          title: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          is_read?: boolean;
          push_error?: string | null;
          push_status?: string;
          read_at?: string | null;
          recipient_id: string;
          source_entity_id?: string | null;
          title: string;
          type: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          is_read?: boolean;
          push_error?: string | null;
          push_status?: string;
          read_at?: string | null;
          recipient_id?: string;
          source_entity_id?: string | null;
          title?: string;
          type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          account_status: string;
          avatar_url: string | null;
          bio: string | null;
          city: string | null;
          created_at: string;
          education_stage: string | null;
          full_name: string;
          governorate: string | null;
          grade_level: string | null;
          id: string;
          school_name: string | null;
          suspended_at: string | null;
          suspension_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_status?: string;
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          education_stage?: string | null;
          full_name: string;
          governorate?: string | null;
          grade_level?: string | null;
          id: string;
          school_name?: string | null;
          suspended_at?: string | null;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          account_status?: string;
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          education_stage?: string | null;
          full_name?: string;
          governorate?: string | null;
          grade_level?: string | null;
          id?: string;
          school_name?: string | null;
          suspended_at?: string | null;
          suspension_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      push_tokens: {
        Row: {
          created_at: string;
          device_name: string | null;
          expo_push_token: string;
          id: string;
          is_active: boolean;
          last_used_at: string;
          platform: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device_name?: string | null;
          expo_push_token: string;
          id?: string;
          is_active?: boolean;
          last_used_at?: string;
          platform: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          device_name?: string | null;
          expo_push_token?: string;
          id?: string;
          is_active?: boolean;
          last_used_at?: string;
          platform?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          priority: string;
          reason: string;
          reporter_id: string;
          resolution_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          target_conversation_id: string | null;
          target_listing_id: string | null;
          target_user_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          priority?: string;
          reason: string;
          reporter_id?: string;
          resolution_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          target_conversation_id?: string | null;
          target_listing_id?: string | null;
          target_user_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          priority?: string;
          reason?: string;
          reporter_id?: string;
          resolution_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          target_conversation_id?: string | null;
          target_listing_id?: string | null;
          target_user_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_target_conversation_id_fkey";
            columns: ["target_conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_target_listing_id_fkey";
            columns: ["target_listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_target_user_id_fkey";
            columns: ["target_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      seller_ratings: {
        Row: {
          comment: string | null;
          created_at: string;
          id: string;
          listing_id: string;
          rater_id: string;
          rating: number;
          seller_id: string;
          transaction_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          listing_id: string;
          rater_id?: string;
          rating: number;
          seller_id: string;
          transaction_id: string;
          updated_at?: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          id?: string;
          listing_id?: string;
          rater_id?: string;
          rating?: number;
          seller_id?: string;
          transaction_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seller_ratings_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_ratings_rater_id_fkey";
            columns: ["rater_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_ratings_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_ratings_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: true;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      transactions: {
        Row: {
          buyer_confirmed_at: string | null;
          buyer_id: string;
          cancelled_at: string | null;
          cancelled_by: string | null;
          completed_at: string | null;
          conversation_id: string;
          created_at: string;
          id: string;
          listing_id: string;
          seller_confirmed_at: string;
          seller_id: string;
          status: string;
          transaction_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          buyer_confirmed_at?: string | null;
          buyer_id: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          completed_at?: string | null;
          conversation_id: string;
          created_at?: string;
          id?: string;
          listing_id: string;
          seller_confirmed_at?: string;
          seller_id?: string;
          status?: string;
          transaction_type: string;
          updated_at?: string;
        };
        Update: {
          buyer_confirmed_at?: string | null;
          buyer_id?: string;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          completed_at?: string | null;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          listing_id?: string;
          seller_confirmed_at?: string;
          seller_id?: string;
          status?: string;
          transaction_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id?: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey";
            columns: ["blocked_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey";
            columns: ["blocker_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      seller_rating_summaries: {
        Row: {
          average_rating: number | null;
          ratings_count: number | null;
          seller_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "seller_ratings_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      admin_get_advanced_analytics: {
        Args: { p_from?: string; p_to?: string };
        Returns: Json;
      };
      admin_get_listing_detail: {
        Args: { p_listing_id: string };
        Returns: Json;
      };
      admin_get_notification_campaign_detail: {
        Args: { p_campaign_id: string };
        Returns: Json;
      };
      admin_get_overview_analytics: {
        Args: { p_from?: string; p_to?: string };
        Returns: Json;
      };
      admin_get_report_detail: { Args: { p_report_id: string }; Returns: Json };
      admin_get_transaction_detail: {
        Args: { p_transaction_id: string };
        Returns: Json;
      };
      admin_get_user_detail: { Args: { p_user_id: string }; Returns: Json };
      admin_list_admin_users: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_audit_logs: {
        Args: {
          p_action?: string;
          p_actor_role?: string;
          p_entity_type?: string;
          p_page?: number;
          p_page_size?: number;
        };
        Returns: Json;
      };
      admin_list_listings: {
        Args: {
          p_category_id?: string;
          p_page?: number;
          p_page_size?: number;
          p_search?: string;
          p_status?: string;
        };
        Returns: Json;
      };
      admin_list_notification_campaigns: {
        Args: { p_page?: number; p_page_size?: number };
        Returns: Json;
      };
      admin_list_reports: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_priority?: string;
          p_reason?: string;
          p_search?: string;
          p_status?: string;
        };
        Returns: Json;
      };
      admin_list_seller_ratings: {
        Args: {
          p_max_rating?: number;
          p_min_rating?: number;
          p_page?: number;
          p_page_size?: number;
          p_search?: string;
        };
        Returns: Json;
      };
      admin_list_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_transactions: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_search?: string;
          p_status?: string;
          p_type?: string;
        };
        Returns: Json;
      };
      admin_list_users: {
        Args: {
          p_governorate?: string;
          p_page?: number;
          p_page_size?: number;
          p_search?: string;
          p_status?: string;
        };
        Returns: Json;
      };
      admin_manage_admin_user: {
        Args: {
          p_is_active: boolean;
          p_reason: string;
          p_role: string;
          p_target_user_id: string;
        };
        Returns: {
          is_active: boolean;
          role: string;
          updated_at: string;
          user_id: string;
        }[];
      };
      admin_moderate_listing: {
        Args: {
          p_expected_updated_at?: string;
          p_listing_id: string;
          p_new_status: string;
          p_reason: string;
        };
        Returns: {
          listing_id: string;
          status: string;
          updated_at: string;
        }[];
      };
      admin_preview_notification_audience: {
        Args: {
          p_audience_type: string;
          p_target_governorate?: string;
          p_target_user_id?: string;
        };
        Returns: Json;
      };
      admin_delete_notification_campaign: {
        Args: { p_campaign_id: string; p_reason: string };
        Returns: Json;
      };
      admin_send_notification_campaign: {
        Args: {
          p_audience_type: string;
          p_body: string;
          p_idempotency_key: string;
          p_target_governorate?: string;
          p_target_user_id?: string;
          p_template_key?: string;
          p_title: string;
        };
        Returns: Json;
      };
      admin_set_user_account_status: {
        Args: { p_reason: string; p_status: string; p_target_user_id: string };
        Returns: {
          account_status: string;
          suspended_at: string;
          suspension_reason: string;
          updated_at: string;
          user_id: string;
        }[];
      };
      admin_transition_report: {
        Args: {
          p_expected_updated_at?: string;
          p_new_status: string;
          p_priority?: string;
          p_report_id: string;
          p_resolution_note?: string;
        };
        Returns: {
          priority: string;
          report_id: string;
          resolution_note: string;
          reviewed_at: string;
          status: string;
          updated_at: string;
        }[];
      };
      admin_update_setting: {
        Args: { p_key: string; p_reason: string; p_value_json: Json };
        Returns: Json;
      };
      get_my_admin_context: {
        Args: Record<PropertyKey, never>;
        Returns: {
          is_active: boolean;
          permissions: string[];
          role: string;
          user_id: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
