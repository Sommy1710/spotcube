
/**
 * @swagger
 * components:
 *   schemas:
 *
 *     GeoLocation:
 *       type: object
 *       properties:
 *         type:
 *           type: string
 *           example: Point
 *
 *         coordinates:
 *           type: array
 *           items:
 *             type: number
 *           example:
 *             - 3.3792
 *             - 6.5244
 *
 *         geoPrecision:
 *           type: string
 *           enum:
 *             - address
 *             - area
 *             - city
 *             - state
 *             - country
 *           example: address
 *
 *
 *     SpotCover:
 *       type: object
 *       properties:
 *         _id:
 *           type: string
 *           example: 687cbf31234dfe5acb52fd12
 *
 *         spotOwner:
 *           type: string
 *           example: 687cbf31234dfe5acb52fd22
 *
 *         username:
 *           type: string
 *           example: spotcubeofficial
 *
 *         coverPhoto:
 *           type: string
 *           example: https://res.cloudinary.com/demo/image/upload/cover.jpg
 *
 *         category:
 *           type: string
 *           enum:
 *             - Bar
 *             - Cafe
 *             - Resturant
 *             - Lounge
 *             - Store
 *             - Club
 *             - Park
 *             - Other
 *           example: Cafe
 *
 *         location:
 *           type: string
 *           example: Landmark Beach, Lagos
 *
 *         geoLocation:
 *           $ref: '#/components/schemas/GeoLocation'
 *
 *         ratingAverage:
 *           type: number
 *           example: 4.5
 *
 *         ratingCount:
 *           type: integer
 *           example: 27
 *
 *         createdAt:
 *           type: string
 *           format: date-time
 *
 *         updatedAt:
 *           type: string
 *           format: date-time
 *
 *
 *     Pagination:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *
 *         limit:
 *           type: integer
 *           example: 10
 *
 *         total:
 *           type: integer
 *           example: 50
 *
 *         totalPages:
 *           type: integer
 *           example: 5
 *
 *
 *     NearbySpotCover:
 *       type: object
 *       properties:
 *         username:
 *           type: string
 *           example: spotcubeofficial
 *
 *         coverPhoto:
 *           type: string
 *           example: https://res.cloudinary.com/demo/image/upload/cover.jpg
 *
 *         category:
 *           type: string
 *           example: Cafe
 *
 *         location:
 *           type: string
 *           example: Lekki Phase 1, Lagos
 *
 *         ratingAverage:
 *           type: number
 *           example: 4.5
 *
 *         ratingCount:
 *           type: integer
 *           example: 27
 *
 *         geoPrecision:
 *           type: string
 *           example: address
 *
 *         tier:
 *           type: integer
 *           description: Location relevance ranking from 1 to 6.
 *           example: 1
 *
 *         distanceKm:
 *           type: number
 *           description: Distance in kilometres. Only returned for applicable nearby location matches.
 *           example: 1.5
 */


/**
 * @swagger
 * /api/spotCover/create-cover:
 *   post:
 *     summary: Create a Spot Cover
 *
 *     description: |
 *       Creates a new Spot Cover for the authenticated Spot Owner.
 *
 *       **Authentication Required**
 *
 *       Only Spot Owners can create Spot Covers.
 *
 *       A cover photo is required.
 *
 *       The maximum cover photo size is 5MB.
 *
 *       The uploaded image is automatically transformed into a 16:9 cover image.
 *
 *       Each Spot Owner can have only one Spot Cover.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - category
 *               - coverPhoto
 *
 *             properties:
 *               category:
 *                 type: string
 *                 enum:
 *                   - Bar
 *                   - Cafe
 *                   - Resturant
 *                   - Lounge
 *                   - Store
 *                   - Club
 *                   - Park
 *                   - Other
 *                 example: Cafe
 *
 *               coverPhoto:
 *                 type: string
 *                 format: binary
 *
 *     responses:
 *
 *       201:
 *         description: Cover created successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Cover created successfully.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     cover:
 *                       $ref: '#/components/schemas/SpotCover'
 *
 *       400:
 *         description: Validation failed or cover photo is missing.
 *
 *       401:
 *         description: Spot Owner authentication required.
 *
 *       409:
 *         description: Spot Owner already has a cover.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/update-cover/{coverId}:
 *   patch:
 *     summary: Update a Spot Cover
 *
 *     description: |
 *       Updates an existing Spot Cover.
 *
 *       **Authentication Required**
 *
 *       Only the Spot Owner who created the cover can update it.
 *
 *       The cover photo and category can be updated.
 *
 *       A new cover photo is optional when updating only the category.
 *
 *       The maximum cover photo size is 5MB.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: coverId
 *         required: true
 *         description: Spot Cover ID
 *         schema:
 *           type: string
 *           example: 687cbf31234dfe5acb52fd12
 *
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               category:
 *                 type: string
 *                 enum:
 *                   - Bar
 *                   - Cafe
 *                   - Resturant
 *                   - Lounge
 *                   - Store
 *                   - Club
 *                   - Park
 *                   - Other
 *                 example: Lounge
 *
 *               coverPhoto:
 *                 type: string
 *                 format: binary
 *
 *     responses:
 *
 *       200:
 *         description: Cover updated successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Cover updated successfully.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     cover:
 *                       $ref: '#/components/schemas/SpotCover'
 *
 *       400:
 *         description: Validation failed or no update fields provided.
 *
 *       401:
 *         description: Spot Owner authentication required.
 *
 *       403:
 *         description: Spot Owner is not authorized to update this cover.
 *
 *       404:
 *         description: Spot Cover not found.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/delete-cover/{coverId}:
 *   delete:
 *     summary: Delete a Spot Cover
 *
 *     description: |
 *       Deletes an existing Spot Cover.
 *
 *       **Authentication Required**
 *
 *       Only the Spot Owner who created the cover can delete it.
 *
 *       The associated Cloudinary image is also deleted when possible.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: coverId
 *         required: true
 *         description: Spot Cover ID
 *         schema:
 *           type: string
 *           example: 687cbf31234dfe5acb52fd12
 *
 *     responses:
 *
 *       200:
 *         description: Cover deleted successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Cover deleted successfully.
 *
 *       401:
 *         description: Spot Owner authentication required.
 *
 *       403:
 *         description: Spot Owner is not authorized to delete this cover.
 *
 *       404:
 *         description: Spot Cover not found.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/my-cover:
 *   get:
 *     summary: Fetch my Spot Cover
 *
 *     description: |
 *       Retrieves the Spot Cover belonging to the authenticated Spot Owner.
 *
 *       **Authentication Required**
 *
 *       Only Spot Owners can access this endpoint.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     responses:
 *
 *       200:
 *         description: Cover fetched successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Cover fetched successfully.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     cover:
 *                       $ref: '#/components/schemas/SpotCover'
 *
 *       401:
 *         description: Spot Owner authentication required.
 *
 *       404:
 *         description: Spot Cover not found.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/spot/{spotOwnerId}:
 *   get:
 *     summary: Fetch a Spot Cover by Spot Owner
 *
 *     description: |
 *       Retrieves the Spot Cover belonging to a specified Spot Owner.
 *
 *       **Authentication Required**
 *
 *       Both Users and Spot Owners can access this endpoint.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     parameters:
 *       - in: path
 *         name: spotOwnerId
 *         required: true
 *         description: Spot Owner ID
 *         schema:
 *           type: string
 *           example: 687cbf31234dfe5acb52fd22
 *
 *     responses:
 *
 *       200:
 *         description: Cover fetched successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Cover fetched successfully.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     cover:
 *                       $ref: '#/components/schemas/SpotCover'
 *
 *       400:
 *         description: Invalid Spot Owner ID.
 *
 *       401:
 *         description: Authentication required.
 *
 *       404:
 *         description: Spot Owner or Spot Cover not found.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/list-spot-covers:
 *   get:
 *     summary: Fetch all Spot Covers
 *
 *     description: |
 *       Retrieves Spot Covers from the platform.
 *
 *       **Authentication Required**
 *
 *       Both Users and Spot Owners can access this endpoint.
 *
 *       Results are paginated.
 *
 *       Covers can optionally be filtered by category.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     parameters:
 *       - in: query
 *         name: category
 *         description: Filter Spot Covers by category.
 *         schema:
 *           type: string
 *           enum:
 *             - Bar
 *             - Cafe
 *             - Resturant
 *             - Lounge
 *             - Store
 *             - Club
 *             - Park
 *             - Other
 *
 *       - in: query
 *         name: page
 *         description: Page number.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *
 *       - in: query
 *         name: limit
 *         description: Number of covers per page. Maximum is 30.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 30
 *           default: 10
 *
 *     responses:
 *
 *       200:
 *         description: Covers fetched successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 message:
 *                   type: string
 *                   example: Covers fetched successfully.
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     covers:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/SpotCover'
 *
 *                     pagination:
 *                       $ref: '#/components/schemas/Pagination'
 *
 *       400:
 *         description: Validation failed.
 *
 *       401:
 *         description: Authentication required.
 *
 *       500:
 *         description: Internal server error.
 */


/**
 * @swagger
 * /api/spotCover/nearby:
 *   get:
 *     summary: Fetch nearby Spot Covers
 *
 *     description: |
 *       Retrieves Spot Covers ranked according to their location relevance
 *       to the authenticated User or Spot Owner.
 *
 *       **Authentication Required**
 *
 *       Both Users and Spot Owners can access this endpoint.
 *
 *       Covers are ranked using the following location order:
 *
 *       1. Same address within the requested radius.
 *       2. Same city or town within 25km.
 *       3. Same state.
 *       4. Same country.
 *       5. Other countries.
 *       6. Covers without an available address or coordinates.
 *
 *       The maximum address search radius is 10km.
 *
 *       Exact coordinates and Spot Owner details are not returned.
 *
 *       Results are paginated.
 *
 *     tags:
 *       - Spot Covers
 *
 *     security:
 *       - CookieAuth: []
 *
 *     parameters:
 *       - in: query
 *         name: radiusKm
 *         description: Search radius in kilometres for same-address matches. Maximum is 10km.
 *         schema:
 *           type: number
 *           default: 2
 *           maximum: 10
 *           example: 2
 *
 *       - in: query
 *         name: page
 *         description: Page number.
 *         schema:
 *           type: integer
 *           default: 1
 *           minimum: 1
 *
 *       - in: query
 *         name: limit
 *         description: Number of covers per page. Maximum is 30.
 *         schema:
 *           type: integer
 *           default: 10
 *           minimum: 1
 *           maximum: 30
 *
 *     responses:
 *
 *       200:
 *         description: Nearby covers fetched successfully.
 *
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *
 *                 data:
 *                   type: object
 *                   properties:
 *                     covers:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/NearbySpotCover'
 *
 *                     page:
 *                       type: integer
 *                       example: 1
 *
 *                     limit:
 *                       type: integer
 *                       example: 10
 *
 *                     radiusKm:
 *                       type: number
 *                       example: 2
 *
 *                     cityRadiusKm:
 *                       type: number
 *                       example: 25
 *
 *       401:
 *         description: Authentication required.
 *
 *       404:
 *         description: Account not found.
 *
 *       500:
 *         description: Internal server error.
 */
