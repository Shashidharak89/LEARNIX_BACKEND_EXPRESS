import { AuthorizedUserService } from "./authorized/authorized-user.service.js";
import { PublicUserService } from "./public/public-user.service.js";

export { AuthorizedUserService, PublicUserService };

export class UserService {
  static async getCurrentUser(token) {
    return AuthorizedUserService.getCurrentUser(token);
  }

  static async verifyUserToken(token) {
    return PublicUserService.verifyUserToken(token);
  }

  static async getPublicProfile(identifier) {
    return PublicUserService.getPublicProfile(identifier);
  }
}
