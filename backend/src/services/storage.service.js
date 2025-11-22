import { supabase, BUCKET_NAME } from '../config/supabase.js';
import { v4 as uuidv4 } from 'uuid';
import path from 'path';

class StorageService {
  /**
   * Upload document to Supabase Storage
   */
  async uploadDocument(buffer, originalFilename, memberId, claimId) {
    try {
      const fileExt = path.extname(originalFilename);
      const timestamp = Date.now();
      const fileName = `${memberId}/${claimId}/${timestamp}-${uuidv4()}${fileExt}`;

      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(fileName, buffer, {
          contentType: this.getContentType(fileExt),
          upsert: false,
        });

      if (error) {
        throw error;
      }

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from(BUCKET_NAME)
        .getPublicUrl(fileName);

      return {
        path: data.path,
        publicUrl: publicUrl,
        fileName: fileName,
      };
    } catch (error) {
      console.error('Storage Upload Error:', error);
      throw new Error(`Failed to upload document: ${error.message}`);
    }
  }

  /**
   * Delete document from Supabase Storage
   */
  async deleteDocument(filePath) {
    try {
      const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .remove([filePath]);

      if (error) {
        throw error;
      }

      return true;
    } catch (error) {
      console.error('Storage Delete Error:', error);
      throw new Error(`Failed to delete document: ${error.message}`);
    }
  }

  /**
   * Get content type from file extension
   */
  getContentType(ext) {
    const contentTypes = {
      '.pdf': 'application/pdf',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
    };
    return contentTypes[ext.toLowerCase()] || 'application/octet-stream';
  }

  /**
   * Download document from Supabase Storage
   */
  async downloadDocument(filePath) {
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .download(filePath);

      if (error) {
        throw error;
      }

      return data;
    } catch (error) {
      console.error('Storage Download Error:', error);
      throw new Error(`Failed to download document: ${error.message}`);
    }
  }
}

const storageService = new StorageService();

export default storageService;
