
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "areas": {
                  Row: {
                    "created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"attachments": {
                  Row: {
                    "channel_id": string,"created_at": string,"duration_ms": number | null,"file_name": string,"height": number | null,"id": string,"kind": Database["public"]['Enums']["attachment_kind"],"message_id": string,"mime_type": string,"position": number,"size_bytes": number,"storage_path": string,"thumb_path": string | null,"waveform": Json | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"created_at"?: string,"duration_ms"?: number | null,"file_name": string,"height"?: number | null,"id": string,"kind": Database["public"]['Enums']["attachment_kind"],"message_id": string,"mime_type": string,"position": number,"size_bytes": number,"storage_path": string,"thumb_path"?: string | null,"waveform"?: Json | null,"width"?: number | null
                  }
                  Update: {
                    "channel_id"?: string,"created_at"?: string,"duration_ms"?: number | null,"file_name"?: string,"height"?: number | null,"id"?: string,"kind"?: Database["public"]['Enums']["attachment_kind"],"message_id"?: string,"mime_type"?: string,"position"?: number,"size_bytes"?: number,"storage_path"?: string,"thumb_path"?: string | null,"waveform"?: Json | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"channel_focus": {
                  Row: {
                    "channel_id": string,"until": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"until"?: string,"user_id": string
                  }
                  Update: {
                    "channel_id"?: string,"until"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "channel_focus_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "channel_focus_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"channel_members": {
                  Row: {
                    "channel_id": string,"joined_at": string,"last_read_at": string,"notify": Database["public"]['Enums']["notify_level"],"role": Database["public"]['Enums']["channel_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"joined_at"?: string,"last_read_at"?: string,"notify"?: Database["public"]['Enums']["notify_level"],"role"?: Database["public"]['Enums']["channel_role"],"user_id": string
                  }
                  Update: {
                    "channel_id"?: string,"joined_at"?: string,"last_read_at"?: string,"notify"?: Database["public"]['Enums']["notify_level"],"role"?: Database["public"]['Enums']["channel_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "channel_members_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "channel_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"channels": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"dm_key": string | null,"id": string,"kind": Database["public"]['Enums']["channel_kind"],"last_message_at": string | null,"name": string | null,"topic": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"dm_key"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["channel_kind"],"last_message_at"?: string | null,"name"?: string | null,"topic"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"dm_key"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["channel_kind"],"last_message_at"?: string | null,"name"?: string | null,"topic"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "channels_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"mentions": {
                  Row: {
                    "channel_id": string,"created_at": string,"message_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"created_at": string,"message_id": string,"user_id": string
                  }
                  Update: {
                    "channel_id"?: string,"created_at"?: string,"message_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mentions_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mentions_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mentions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "author_id": string | null,"body": string,"channel_id": string,"created_at": string,"deleted_at": string | null,"edited_at": string | null,"id": string,"kind": Database["public"]['Enums']["message_kind"],"member_event": Json | null,"reply_to_id": string | null,"task_event": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"channel_id": string,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id": string,"kind"?: Database["public"]['Enums']["message_kind"],"member_event"?: Json | null,"reply_to_id"?: string | null,"task_event"?: Json | null
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"channel_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"edited_at"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["message_kind"],"member_event"?: Json | null,"reply_to_id"?: string | null,"task_event"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_reply_to_id_fkey"
      columns: ["reply_to_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_areas": {
                  Row: {
                    "area_id": string,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"profile_id": string
                  }
                  Update: {
                    "area_id"?: string,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_areas_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profile_areas_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"display_name": string | null,"email": string,"founder": boolean,"id": string,"locale": Database["public"]['Enums']["profile_locale"],"role": Database["public"]['Enums']["company_role"],"status": Database["public"]['Enums']["profile_status"],"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"display_name"?: string | null,"email": string,"founder"?: boolean,"id": string,"locale"?: Database["public"]['Enums']["profile_locale"],"role"?: Database["public"]['Enums']["company_role"],"status"?: Database["public"]['Enums']["profile_status"],"username"?: string | null
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"display_name"?: string | null,"email"?: string,"founder"?: boolean,"id"?: string,"locale"?: Database["public"]['Enums']["profile_locale"],"role"?: Database["public"]['Enums']["company_role"],"status"?: Database["public"]['Enums']["profile_status"],"username"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"p256dh": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"p256dh": string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reactions": {
                  Row: {
                    "channel_id": string,"created_at": string,"emoji": Database["public"]['Enums']["reaction_emoji"],"message_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"created_at"?: string,"emoji": Database["public"]['Enums']["reaction_emoji"],"message_id": string,"user_id": string
                  }
                  Update: {
                    "channel_id"?: string,"created_at"?: string,"emoji"?: Database["public"]['Enums']["reaction_emoji"],"message_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reactions_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "channel_id": string,"completed_at": string | null,"created_at": string,"created_by": string | null,"due_date": string | null,"id": string,"owner_id": string | null,"source_message_id": string | null,"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel_id": string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"id": string,"owner_id"?: string | null,"source_message_id"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "channel_id"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"due_date"?: string | null,"id"?: string,"owner_id"?: string | null,"source_message_id"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_channel_id_fkey"
      columns: ["channel_id"]
isOneToOne: false
      referencedRelation: "channels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_source_message_id_fkey"
      columns: ["source_message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "browse_channels":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"member_count": number,"name": string,"topic": string
            }[]
                           },
"channel_messages":
{ Args: { "p_before_created_at"?: string,"p_before_id"?: string,"p_channel_id": string }; Returns: Json[]
                           },
"channel_messages_through":
{ Args: { "p_before_created_at": string,"p_before_id": string,"p_channel_id": string,"p_through_id": string }; Returns: Json[]
                           },
"channel_name_available":
{ Args: { "p_name": string }; Returns: boolean
                           },
"claim_cleanup":
{ Args: { "p_request": string }; Returns: Json
                           },
"claim_push":
{ Args: { "p_request": string }; Returns: Json
                           },
"finish_setup":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mark_read":
{ Args: { "p_channel_id": string,"p_through"?: string }; Returns: string
                           },
"my_channels":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"dm_user_id": string,"id": string,"joined_at": string,"kind": Database["public"]['Enums']["channel_kind"],"last_message_at": string,"last_message_author_id": string,"last_message_preview": string,"last_read_at": string,"member_count": number,"mention_count": number,"name": string,"notify": Database["public"]['Enums']["notify_level"],"role": Database["public"]['Enums']["channel_role"],"topic": string,"unread_count": number
            }[]
                           },
"open_dm":
{ Args: { "p_user_id": string }; Returns: string
                           },
"other_channels":
{ Args: Record<PropertyKey, never>; Returns: {
              "archived_at": string,"id": string,"kind": Database["public"]['Enums']["channel_kind"],"last_message_at": string,"member_count": number,"name": string,"topic": string
            }[]
                           },
"prepare_person":
{ Args: { "p_display_name": string,"p_role": Database["public"]['Enums']["company_role"],"p_user_id": string,"p_username": string }; Returns: undefined
                           },
"remove_person":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"reset_person":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"search":
{ Args: { "p_before_created_at"?: string,"p_before_id"?: string,"p_channel_id"?: string,"p_kind"?: Database["public"]['Enums']["search_kind"],"p_query": string }; Returns: {
              "author_id": string,"body": string,"channel_id": string,"created_at": string,"file_id": string,"file_kind": Database["public"]['Enums']["attachment_kind"],"file_name": string,"message_id": string,"mime_type": string,"size_bytes": number
            }[]
                           },
"send_message":
{ Args: { "p_attachments"?: Json,"p_body": string,"p_channel_id": string,"p_id": string,"p_reply_to_id"?: string }; Returns: Json
                           },
"set_company_role":
{ Args: { "p_role": Database["public"]['Enums']["company_role"],"p_user_id": string }; Returns: undefined
                           },
"username_available":
{ Args: { "p_username": string }; Returns: boolean
                           }
          }
          Enums: {
            "attachment_kind": "image"|"file"|"voice"|"video","channel_kind": "public"|"private"|"dm","channel_role": "admin"|"member","company_role": "admin"|"member","message_kind": "text"|"task"|"member","notify_level": "all"|"mentions"|"none","profile_locale": "es"|"en","profile_status": "invited"|"active"|"removed","reaction_emoji": "thumbs_up"|"heart"|"laugh"|"wow"|"sad"|"pray"|"fire"|"check","search_kind": "messages"|"files","task_status": "todo"|"doing"|"done"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "attachment_kind": ["image", "file", "voice", "video"],"channel_kind": ["public", "private", "dm"],"channel_role": ["admin", "member"],"company_role": ["admin", "member"],"message_kind": ["text", "task", "member"],"notify_level": ["all", "mentions", "none"],"profile_locale": ["es", "en"],"profile_status": ["invited", "active", "removed"],"reaction_emoji": ["thumbs_up", "heart", "laugh", "wow", "sad", "pray", "fire", "check"],"search_kind": ["messages", "files"],"task_status": ["todo", "doing", "done"]
          }
        }
} as const
